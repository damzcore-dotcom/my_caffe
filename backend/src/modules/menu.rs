use axum::{
    extract::{Path, Query, State},
    Json,
};
use chrono::Utc;
use serde::{Deserialize, Serialize};
use uuid::Uuid;

use crate::error::{AppError, AppResult};
use crate::models::{
    AuditLog, Branch, BranchMenuOverride, Ingredient, KitchenStation, MenuItem, PublicMenuItem,
    RecipeIngredientSpec, RoleCode, Tenant, WsEvent,
};
use crate::modules::auth::{ensure_roles, ensure_tenant_access, Claims};
use crate::state::{AppState, DataStore};

/// Resolves an ingredient for a given branch: matches exact ingredient_id in that branch first,
/// and falls back to matching by ingredient name in that branch so 1 brand recipe works across all branches.
pub fn find_branch_ingredient<'a>(
    store: &'a DataStore,
    branch_id: Uuid,
    spec: &RecipeIngredientSpec,
) -> Option<&'a Ingredient> {
    store
        .ingredients
        .iter()
        .find(|i| i.id == spec.ingredient_id && i.branch_id == branch_id)
        .or_else(|| {
            store.ingredients.iter().find(|i| {
                i.branch_id == branch_id
                    && i.name.eq_ignore_ascii_case(spec.ingredient_name.trim())
            })
        })
}

/// Computes live BOM HPP (Cost of Goods) and max portions possible from ingredient stock alone.
pub fn compute_bom_metrics(
    store: &DataStore,
    branch_id: Option<Uuid>,
    menu: &MenuItem,
) -> (i64, Option<i32>) {
    if menu.recipe_specs.is_empty() {
        return (0, None);
    }

    let mut total_hpp: f64 = 0.0;
    let mut bom_min: Option<i32> = None;

    for spec in &menu.recipe_specs {
        if spec.quantity <= 0.0 {
            continue;
        }
        let ing_opt = match branch_id {
            Some(bid) => find_branch_ingredient(store, bid, spec),
            None => store
                .ingredients
                .iter()
                .find(|i| i.id == spec.ingredient_id)
                .or_else(|| {
                    store
                        .ingredients
                        .iter()
                        .find(|i| i.name.eq_ignore_ascii_case(spec.ingredient_name.trim()))
                }),
        };

        if let Some(ing) = ing_opt {
            total_hpp += (ing.unit_cost as f64) * spec.quantity;
            let possible = (ing.current_stock / spec.quantity).floor().max(0.0) as i32;
            bom_min = Some(match bom_min {
                Some(prev) => prev.min(possible),
                None => possible,
            });
        }
    }

    (total_hpp.round() as i64, bom_min)
}

/// Computes live effective availability & remaining portions by combining:
/// 1) Manual branch override (`is_available` & optional daily `stock_portion`)
/// 2) Live ingredient BOM stock (`min floor(current_stock / spec.quantity)` across all recipe ingredients in this branch)
/// So if an ingredient runs out (e.g. Fresh Milk = 0 ml), all dependent menus automatically flip to Sold Out (0 portions)!
pub fn compute_effective_stock(
    store: &DataStore,
    branch_id: Uuid,
    menu: &MenuItem,
    ov: Option<&BranchMenuOverride>,
) -> (bool, Option<i32>) {
    let manual_available = ov.map(|o| o.is_available).unwrap_or(true);
    let manual_portion = ov.and_then(|o| o.stock_portion);
    let (_hpp, bom_min) = compute_bom_metrics(store, Some(branch_id), menu);

    let effective_portion = match (manual_portion, bom_min) {
        (Some(m), Some(b)) => Some(m.min(b)),
        (Some(m), None) => Some(m),
        (None, Some(b)) => Some(b),
        (None, None) => None,
    };

    let effective_available =
        manual_available && effective_portion.map(|p| p > 0).unwrap_or(true);

    (effective_available, effective_portion)
}

#[derive(Debug, Serialize)]
pub struct PublicMenuResponse {
    pub tenant: Tenant,
    pub branch: Branch,
    pub categories: Vec<String>,
    pub items: Vec<PublicMenuItem>,
}

#[derive(Debug, Deserialize)]
pub struct AdminMenuQuery {
    pub branch_id: Option<Uuid>,
}

#[derive(Debug, Serialize)]
pub struct AdminMenuItemView {
    pub id: Uuid,
    pub sku: String,
    pub name: String,
    pub category: String,
    pub station: KitchenStation,
    pub description: String,
    pub base_price: i64,
    pub effective_price: i64,
    pub price_override: Option<i64>,
    pub cost_of_goods: i64,
    pub bom_hpp: i64,
    pub bom_max_portions: Option<i32>,
    pub gross_margin_pct: f64,
    pub prep_minutes: i32,
    pub image_url: String,
    pub allergens: Vec<String>,
    pub recipe_steps: Vec<String>,
    pub recipe_specs: Vec<RecipeIngredientSpec>,
    pub is_best_seller_pinned: bool,
    pub is_available: bool,
    pub stock_portion: Option<i32>,
    pub sales_30d: i32,
}

#[derive(Debug, Deserialize)]
pub struct RecipeSpecInput {
    pub ingredient_id: Uuid,
    pub quantity: f64,
}

#[derive(Debug, Deserialize)]
pub struct UpdateMenuRecipeRequest {
    pub recipe_specs: Vec<RecipeSpecInput>,
    pub recipe_steps: Option<Vec<String>>,
    pub auto_sync_cogs: Option<bool>,
}

#[derive(Debug, Deserialize)]
pub struct CreateMenuRequest {
    pub sku: Option<String>,
    pub name: String,
    pub category: String,
    pub station: KitchenStation,
    pub description: String,
    pub base_price: i64,
    pub cost_of_goods: Option<i64>,
    pub prep_minutes: Option<i32>,
    pub image_url: Option<String>,
    pub allergens: Option<Vec<String>>,
    pub is_best_seller_pinned: Option<bool>,
    pub initial_stock_portion: Option<i32>,
    pub branch_id: Option<Uuid>,
}

#[derive(Debug, Deserialize)]
pub struct UpdateMenuRequest {
    pub name: Option<String>,
    pub category: Option<String>,
    pub station: Option<KitchenStation>,
    pub description: Option<String>,
    pub base_price: Option<i64>,
    pub cost_of_goods: Option<i64>,
    pub prep_minutes: Option<i32>,
    pub image_url: Option<String>,
    pub allergens: Option<Vec<String>>,
    pub is_best_seller_pinned: Option<bool>,
}

#[derive(Debug, Deserialize)]
pub struct UpdateMenuAvailabilityRequest {
    pub branch_id: Uuid,
    pub is_available: bool,
    pub stock_portion: Option<i32>,
    pub price_override: Option<i64>,
}

/// GET /public/{cafe_slug}/{branch_slug}/menu
pub async fn get_public_branch_menu(
    Path((cafe_slug, branch_slug)): Path<(String, String)>,
    State(state): State<AppState>,
) -> AppResult<Json<PublicMenuResponse>> {
    let store = state.store.read().await;

    let resolved_cafe = if cafe_slug == "kopi-botani" {
        "pendopo-coffee"
    } else {
        cafe_slug.as_str()
    };
    let resolved_branch = if branch_slug == "kemang" {
        "purwakarta"
    } else {
        branch_slug.as_str()
    };

    let tenant = store
        .tenants
        .iter()
        .find(|t| t.slug == resolved_cafe && t.is_active)
        .cloned()
        .ok_or_else(|| AppError::NotFound(format!("Kafe '{}' tidak ditemukan", cafe_slug)))?;

    let branch = store
        .branches
        .iter()
        .find(|b| b.tenant_id == tenant.id && b.slug == resolved_branch)
        .cloned()
        .ok_or_else(|| AppError::NotFound(format!("Cabang '{}' tidak ditemukan", branch_slug)))?;

    // Compute 30-day sales threshold for automatic Best Seller badge (top ~35% or >= 350 sales)
    let tenant_menus: Vec<_> = store
        .menus
        .iter()
        .filter(|m| m.tenant_id == tenant.id)
        .collect();

    let mut categories: Vec<String> = Vec::new();
    let mut items: Vec<PublicMenuItem> = Vec::new();

    for m in tenant_menus {
        if !categories.contains(&m.category) {
            categories.push(m.category.clone());
        }

        let ov = store
            .branch_menu_overrides
            .iter()
            .find(|o| o.branch_id == branch.id && o.menu_id == m.id);

        let price = ov.and_then(|o| o.price_override).unwrap_or(m.base_price);
        let (is_available, stock_portion) = compute_effective_stock(&store, branch.id, m, ov);
        let is_best_seller = m.is_best_seller_pinned || m.sales_30d >= 350;

        items.push(PublicMenuItem {
            id: m.id,
            sku: m.sku.clone(),
            name: m.name.clone(),
            category: m.category.clone(),
            station: m.station.clone(),
            description: m.description.clone(),
            price,
            prep_minutes: m.prep_minutes,
            image_url: m.image_url.clone(),
            allergens: m.allergens.clone(),
            recipe_steps: m.recipe_steps.clone(),
            recipe_specs: m.recipe_specs.clone(),
            variants: m.variants.clone(),
            is_best_seller,
            is_available,
            stock_portion,
            sales_30d: m.sales_30d,
        });
    }

    Ok(Json(PublicMenuResponse {
        tenant,
        branch,
        categories,
        items,
    }))
}

/// PATCH /menus/{id}/availability — Kitchen, Branch Manager, or Owner marks menu out-of-stock or updates branch price
pub async fn update_menu_availability(
    claims: Claims,
    Path(menu_id): Path<Uuid>,
    State(state): State<AppState>,
    Json(payload): Json<UpdateMenuAvailabilityRequest>,
) -> AppResult<Json<serde_json::Value>> {
    ensure_roles(
        &claims,
        &[RoleCode::Owner, RoleCode::BranchManager, RoleCode::Kitchen],
    )?;

    let mut store = state.store.write().await;
    let menu = store
        .menus
        .iter()
        .find(|m| m.id == menu_id)
        .cloned()
        .ok_or_else(|| AppError::NotFound("Menu tidak ditemukan".into()))?;

    ensure_tenant_access(&claims, menu.tenant_id)?;

    // Verify branch belongs to this tenant
    let valid_branch = store
        .branches
        .iter()
        .any(|b| b.id == payload.branch_id && b.tenant_id == menu.tenant_id);
    if !valid_branch {
        return Err(AppError::Forbidden(
            "Cabang tidak sesuai dengan tenant menu ini".into(),
        ));
    }

    // Security: ONLY Owner & BranchManager may change branch menu prices (Kitchen may only toggle stock/86!)
    if payload.price_override.is_some()
        && !matches!(claims.role, RoleCode::Owner | RoleCode::BranchManager)
    {
        return Err(AppError::Forbidden(
            "Hanya Owner atau Manajer Cabang yang dapat mengubah harga menu".into(),
        ));
    }
    if let Some(p) = payload.price_override {
        if p < 0 {
            return Err(AppError::BadRequest("Harga menu tidak boleh negatif".into()));
        }
    }
    if let Some(s) = payload.stock_portion {
        if s < 0 {
            return Err(AppError::BadRequest("Stok porsi tidak boleh negatif".into()));
        }
    }

    if let Some(ov) = store
        .branch_menu_overrides
        .iter_mut()
        .find(|o| o.branch_id == payload.branch_id && o.menu_id == menu_id)
    {
        ov.is_available = payload.is_available;
        if payload.stock_portion.is_some() {
            ov.stock_portion = payload.stock_portion;
        }
        if payload.price_override.is_some() {
            ov.price_override = payload.price_override;
        }
    } else {
        store
            .branch_menu_overrides
            .push(crate::models::BranchMenuOverride {
                branch_id: payload.branch_id,
                menu_id,
                price_override: payload.price_override,
                is_available: payload.is_available,
                stock_portion: payload.stock_portion,
            });
    }

    drop(store);
    state
        .broadcast_branch(
            payload.branch_id,
            WsEvent::CatalogUpdated {
                kind: "menu".into(),
            },
        )
        .await;

    Ok(Json(serde_json::json!({
        "menu_id": menu_id,
        "branch_id": payload.branch_id,
        "is_available": payload.is_available,
        "stock_portion": payload.stock_portion,
        "price_override": payload.price_override
    })))
}

/// GET /admin/menus — List all brand menus with branch override details
pub async fn list_admin_menus(
    claims: Claims,
    Query(query): Query<AdminMenuQuery>,
    State(state): State<AppState>,
) -> AppResult<Json<Vec<AdminMenuItemView>>> {
    ensure_roles(&claims, &[RoleCode::Owner, RoleCode::BranchManager])?;
    let tenant_id = claims
        .tenant_id
        .ok_or_else(|| AppError::Forbidden("Tenant tidak ditemukan di token".into()))?;

    let store = state.store.read().await;
    let target_branch_id = query.branch_id.or_else(|| {
        store
            .branches
            .iter()
            .find(|b| b.tenant_id == tenant_id)
            .map(|b| b.id)
    });

    let items = store
        .menus
        .iter()
        .filter(|m| m.tenant_id == tenant_id)
        .map(|m| {
            let ov = target_branch_id.and_then(|bid| {
                store
                    .branch_menu_overrides
                    .iter()
                    .find(|o| o.branch_id == bid && o.menu_id == m.id)
            });
            let price_override = ov.and_then(|o| o.price_override);
            let effective_price = price_override.unwrap_or(m.base_price);
            let (eff_avail, eff_portion) = match target_branch_id {
                Some(bid) => compute_effective_stock(&store, bid, m, ov),
                None => (
                    ov.map(|o| o.is_available).unwrap_or(true),
                    ov.and_then(|o| o.stock_portion),
                ),
            };
            let (bom_hpp, bom_max_portions) = compute_bom_metrics(&store, target_branch_id, m);
            let active_hpp = if bom_hpp > 0 { bom_hpp } else { m.cost_of_goods };
            let gross_margin_pct = if effective_price > 0 {
                (((effective_price - active_hpp) as f64 / effective_price as f64) * 100.0 * 10.0)
                    .round()
                    / 10.0
            } else {
                0.0
            };
            AdminMenuItemView {
                id: m.id,
                sku: m.sku.clone(),
                name: m.name.clone(),
                category: m.category.clone(),
                station: m.station.clone(),
                description: m.description.clone(),
                base_price: m.base_price,
                effective_price,
                price_override,
                cost_of_goods: m.cost_of_goods,
                bom_hpp,
                bom_max_portions,
                gross_margin_pct,
                prep_minutes: m.prep_minutes,
                image_url: m.image_url.clone(),
                allergens: m.allergens.clone(),
                recipe_steps: m.recipe_steps.clone(),
                recipe_specs: m.recipe_specs.clone(),
                is_best_seller_pinned: m.is_best_seller_pinned,
                is_available: eff_avail,
                stock_portion: eff_portion,
                sales_30d: m.sales_30d,
            }
        })
        .collect();

    Ok(Json(items))
}

/// POST /admin/menus — Create a new brand menu item
pub async fn create_menu(
    claims: Claims,
    State(state): State<AppState>,
    Json(payload): Json<CreateMenuRequest>,
) -> AppResult<Json<MenuItem>> {
    ensure_roles(&claims, &[RoleCode::Owner, RoleCode::BranchManager])?;
    let tenant_id = claims
        .tenant_id
        .ok_or_else(|| AppError::Forbidden("Tenant tidak ditemukan".into()))?;

    if payload.name.trim().is_empty() {
        return Err(AppError::BadRequest("Nama menu wajib diisi".into()));
    }
    if payload.base_price < 0 {
        return Err(AppError::BadRequest("Harga tidak boleh negatif".into()));
    }

    let mut store = state.store.write().await;
    let id = Uuid::new_v4();
    let sku = payload
        .sku
        .filter(|s| !s.trim().is_empty())
        .unwrap_or_else(|| format!("MNU-{}", &id.to_string()[..6].to_uppercase()));

    let item = MenuItem {
        id,
        tenant_id,
        sku,
        name: payload.name.trim().to_string(),
        category: payload.category.trim().to_string(),
        station: payload.station,
        description: payload.description.trim().to_string(),
        base_price: payload.base_price,
        cost_of_goods: payload.cost_of_goods.unwrap_or(payload.base_price / 3),
        prep_minutes: payload.prep_minutes.unwrap_or(5).max(1),
        image_url: payload
            .image_url
            .filter(|s| !s.trim().is_empty())
            .unwrap_or_else(|| {
                "https://images.unsplash.com/photo-1515823064-d6e0c04616a7?auto=format&fit=crop&w=600&q=80"
                    .to_string()
            }),
        allergens: payload.allergens.unwrap_or_default(),
        recipe_steps: vec!["Siapkan bahan sesuai standar resep cabang".to_string()],
        recipe_specs: vec![],
        variants: vec![],
        is_best_seller_pinned: payload.is_best_seller_pinned.unwrap_or(false),
        sales_30d: 0,
    };

    store.menus.push(item.clone());

    if let Some(branch_id) = payload.branch_id {
        store.branch_menu_overrides.push(BranchMenuOverride {
            branch_id,
            menu_id: id,
            price_override: None,
            is_available: true,
            stock_portion: payload.initial_stock_portion.or(Some(25)),
        });
    }

    store.audit_logs.push(AuditLog {
        id: Uuid::new_v4(),
        tenant_id,
        branch_id: payload.branch_id,
        actor_name: claims.full_name,
        action: "menu_created".into(),
        entity_type: "menu".into(),
        entity_id: Some(id),
        details: format!("Menu baru '{}' ditambahkan (Rp{})", item.name, item.base_price),
        created_at: Utc::now(),
    });
    drop(store);

    state
        .broadcast_tenant(
            tenant_id,
            WsEvent::CatalogUpdated {
                kind: "menu".into(),
            },
        )
        .await;

    Ok(Json(item))
}

/// PATCH /admin/menus/{id} — Update menu name, price, COGS, category, or best seller pin
pub async fn update_menu(
    claims: Claims,
    Path(menu_id): Path<Uuid>,
    State(state): State<AppState>,
    Json(payload): Json<UpdateMenuRequest>,
) -> AppResult<Json<MenuItem>> {
    ensure_roles(&claims, &[RoleCode::Owner, RoleCode::BranchManager])?;
    let mut store = state.store.write().await;

    let idx = store
        .menus
        .iter()
        .position(|m| m.id == menu_id)
        .ok_or_else(|| AppError::NotFound("Menu tidak ditemukan".into()))?;

    ensure_tenant_access(&claims, store.menus[idx].tenant_id)?;

    let old_price = store.menus[idx].base_price;
    if let Some(v) = payload.name {
        if !v.trim().is_empty() {
            store.menus[idx].name = v.trim().to_string();
        }
    }
    if let Some(v) = payload.category {
        store.menus[idx].category = v.trim().to_string();
    }
    if let Some(v) = payload.station {
        store.menus[idx].station = v;
    }
    if let Some(v) = payload.description {
        store.menus[idx].description = v.trim().to_string();
    }
    if let Some(v) = payload.base_price {
        store.menus[idx].base_price = v.max(0);
    }
    if let Some(v) = payload.cost_of_goods {
        store.menus[idx].cost_of_goods = v.max(0);
    }
    if let Some(v) = payload.prep_minutes {
        store.menus[idx].prep_minutes = v.max(1);
    }
    if let Some(v) = payload.image_url {
        if !v.trim().is_empty() {
            store.menus[idx].image_url = v.trim().to_string();
        }
    }
    if let Some(v) = payload.allergens {
        store.menus[idx].allergens = v;
    }
    if let Some(v) = payload.is_best_seller_pinned {
        store.menus[idx].is_best_seller_pinned = v;
    }

    let updated = store.menus[idx].clone();
    store.audit_logs.push(AuditLog {
        id: Uuid::new_v4(),
        tenant_id: updated.tenant_id,
        branch_id: None,
        actor_name: claims.full_name,
        action: "price_change".into(),
        entity_type: "menu".into(),
        entity_id: Some(updated.id),
        details: format!(
            "Update menu '{}': harga Rp{} -> Rp{}",
            updated.name, old_price, updated.base_price
        ),
        created_at: Utc::now(),
    });
    let tenant_id = updated.tenant_id;
    drop(store);

    state
        .broadcast_tenant(
            tenant_id,
            WsEvent::CatalogUpdated {
                kind: "menu".into(),
            },
        )
        .await;

    Ok(Json(updated))
}

/// PUT /admin/menus/{menu_id}/recipe — Save BOM recipe ingredients + KDS steps & auto-sync HPP (COGS)
pub async fn update_menu_recipe(
    claims: Claims,
    Path(menu_id): Path<Uuid>,
    State(state): State<AppState>,
    Json(payload): Json<UpdateMenuRecipeRequest>,
) -> AppResult<Json<MenuItem>> {
    ensure_roles(&claims, &[RoleCode::Owner, RoleCode::BranchManager])?;
    let mut store = state.store.write().await;

    let idx = store
        .menus
        .iter()
        .position(|m| m.id == menu_id)
        .ok_or_else(|| AppError::NotFound("Menu tidak ditemukan".into()))?;
    let tenant_id = store.menus[idx].tenant_id;
    ensure_tenant_access(&claims, tenant_id)?;

    let mut hydrated_specs: Vec<RecipeIngredientSpec> = Vec::new();
    let mut computed_hpp: f64 = 0.0;

    for row in payload.recipe_specs {
        if row.quantity <= 0.0 || !row.quantity.is_finite() {
            return Err(AppError::BadRequest(
                "Takaran bahan pada resep harus lebih besar dari 0".into(),
            ));
        }
        let ing = store
            .ingredients
            .iter()
            .find(|i| i.id == row.ingredient_id && i.tenant_id == tenant_id)
            .cloned()
            .ok_or_else(|| {
                AppError::BadRequest("Salah satu bahan baku tidak ditemukan di stok cabang".into())
            })?;

        // Merge duplicate ingredient rows cleanly if sent twice
        if let Some(existing) = hydrated_specs
            .iter_mut()
            .find(|s| s.ingredient_id == ing.id)
        {
            existing.quantity += row.quantity;
        } else {
            hydrated_specs.push(RecipeIngredientSpec {
                ingredient_id: ing.id,
                ingredient_name: ing.name.clone(),
                quantity: row.quantity,
                unit: ing.unit.clone(),
            });
        }
        computed_hpp += (ing.unit_cost as f64) * row.quantity;
    }

    store.menus[idx].recipe_specs = hydrated_specs;
    if let Some(steps) = payload.recipe_steps {
        let clean_steps: Vec<String> = steps
            .into_iter()
            .map(|s| s.trim().to_string())
            .filter(|s| !s.is_empty())
            .collect();
        if !clean_steps.is_empty() {
            store.menus[idx].recipe_steps = clean_steps;
        }
    }

    let auto_sync = payload.auto_sync_cogs.unwrap_or(true);
    if auto_sync && !store.menus[idx].recipe_specs.is_empty() {
        store.menus[idx].cost_of_goods = computed_hpp.round().max(0.0) as i64;
    }

    let updated = store.menus[idx].clone();
    store.audit_logs.push(AuditLog {
        id: Uuid::new_v4(),
        tenant_id,
        branch_id: None,
        actor_name: claims.full_name,
        action: "recipe_updated".into(),
        entity_type: "menu".into(),
        entity_id: Some(updated.id),
        details: format!(
            "Resep '{}' diperbarui ({} bahan baku, HPP Rp{})",
            updated.name,
            updated.recipe_specs.len(),
            updated.cost_of_goods
        ),
        created_at: Utc::now(),
    });
    drop(store);

    state
        .broadcast_tenant(
            tenant_id,
            WsEvent::CatalogUpdated {
                kind: "menu".into(),
            },
        )
        .await;

    Ok(Json(updated))
}

/// DELETE /admin/menus/{id}
pub async fn delete_menu(
    claims: Claims,
    Path(menu_id): Path<Uuid>,
    State(state): State<AppState>,
) -> AppResult<Json<serde_json::Value>> {
    ensure_roles(&claims, &[RoleCode::Owner])?;
    let mut store = state.store.write().await;

    let idx = store
        .menus
        .iter()
        .position(|m| m.id == menu_id)
        .ok_or_else(|| AppError::NotFound("Menu tidak ditemukan".into()))?;
    ensure_tenant_access(&claims, store.menus[idx].tenant_id)?;

    let removed = store.menus.remove(idx);
    store.branch_menu_overrides.retain(|o| o.menu_id != menu_id);
    store.audit_logs.push(AuditLog {
        id: Uuid::new_v4(),
        tenant_id: removed.tenant_id,
        branch_id: None,
        actor_name: claims.full_name,
        action: "menu_deleted".into(),
        entity_type: "menu".into(),
        entity_id: Some(removed.id),
        details: format!("Menu '{}' dihapus dari katalog", removed.name),
        created_at: Utc::now(),
    });
    let tenant_id = removed.tenant_id;
    drop(store);

    state
        .broadcast_tenant(
            tenant_id,
            WsEvent::CatalogUpdated {
                kind: "menu".into(),
            },
        )
        .await;

    Ok(Json(serde_json::json!({ "deleted": true, "id": menu_id })))
}
