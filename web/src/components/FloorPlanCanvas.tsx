"use client";

import { useRef, useState } from "react";
import {
  AlertTriangle,
  ChefHat,
  Clock,
  Coffee,
  DoorOpen,
  Music,
  Move,
  Sparkles,
  Square,
  Trees,
  Users,
} from "lucide-react";
import type {
  CafeTable,
  FloorLandmark,
  TableLiveSummary,
  TableStatus,
} from "@/lib/types";

export const CANVAS_WIDTH = 900;
export const CANVAS_HEIGHT = 520;

export const TABLE_STATUS_STYLE: Record<
  TableStatus,
  { label: string; bg: string; border: string; dot: string; text: string; chair: string }
> = {
  available: {
    label: "Kosong",
    bg: "bg-[#E5F3E7]",
    border: "border-[#5D9668]",
    dot: "bg-[#2F855A]",
    text: "text-[#2F855A]",
    chair: "bg-[#8FC299]",
  },
  occupied: {
    label: "Terisi",
    bg: "bg-[#FCE4E4]",
    border: "border-[#EE6C4D]",
    dot: "bg-[#DC2626]",
    text: "text-[#DC2626]",
    chair: "bg-[#F39A86]",
  },
  reserved: {
    label: "Reservasi",
    bg: "bg-[#FEF5D4]",
    border: "border-[#F59E0B]",
    dot: "bg-[#D97706]",
    text: "text-[#B45309]",
    chair: "bg-[#F5C563]",
  },
  preorder_ready: {
    label: "Pre-Order",
    bg: "bg-[#E3F0FB]",
    border: "border-[#3B82F6]",
    dot: "bg-[#2563EB]",
    text: "text-[#1D4ED8]",
    chair: "bg-[#93C5FD]",
  },
  cleaning: {
    label: "Perlu Bersih",
    bg: "bg-[#FFEDD5]",
    border: "border-[#EA580C]",
    dot: "bg-[#EA580C]",
    text: "text-[#C2410C]",
    chair: "bg-[#FDBA74]",
  },
};

export const OCCUPIED_PAID_STYLE = {
  label: "Terisi • Lunas",
  bg: "bg-[#CCFBF1]",
  border: "border-[#0D9488]",
  dot: "bg-[#0D9488]",
  text: "text-[#0F766E]",
  chair: "bg-[#5EEAD4]",
};

export const LANDMARK_STYLE: Record<
  string,
  { bg: string; border: string; text: string; badge: string }
> = {
  bar: {
    bg: "bg-[#5D9668]/90",
    border: "border-[#1F3A2B]",
    text: "text-white",
    badge: "Coffee Bar",
  },
  kitchen: {
    bg: "bg-[#FEF5D4]",
    border: "border-[#D97706]",
    text: "text-[#92400E]",
    badge: "Dapur",
  },
  entrance: {
    bg: "bg-[#E3F0FB]",
    border: "border-[#2563EB]",
    text: "text-[#1E40AF]",
    badge: "Pintu",
  },
  garden: {
    bg: "bg-[#D1FAE5]/90",
    border: "border-[#10B981]",
    text: "text-[#065F46]",
    badge: "Taman",
  },
  stage: {
    bg: "bg-[#FCE7F3]",
    border: "border-[#DB2777]",
    text: "text-[#9D174D]",
    badge: "Panggung",
  },
  restroom: {
    bg: "bg-[#F1F5F9]",
    border: "border-[#64748B]",
    text: "text-[#334155]",
    badge: "Toilet",
  },
  wall: {
    bg: "bg-[#334155]",
    border: "border-[#0F172A]",
    text: "text-white",
    badge: "Sekat",
  },
};

function LandmarkIcon({ kind }: { kind: string }) {
  switch (kind) {
    case "bar":
      return <Coffee className="h-3.5 w-3.5 shrink-0" />;
    case "kitchen":
      return <ChefHat className="h-3.5 w-3.5 shrink-0" />;
    case "entrance":
      return <DoorOpen className="h-3.5 w-3.5 shrink-0" />;
    case "garden":
      return <Trees className="h-3.5 w-3.5 shrink-0" />;
    case "stage":
      return <Music className="h-3.5 w-3.5 shrink-0" />;
    default:
      return <Square className="h-3 w-3 shrink-0" />;
  }
}

/** Renders realistic miniature chairs around a table according to capacity & shape */
function TableChairs({
  capacity,
  shape,
  chairClass,
}: {
  capacity: number;
  shape: string;
  chairClass: string;
}) {
  const count = Math.min(Math.max(capacity, 1), 12);
  if (shape === "round") {
    return (
      <>
        {Array.from({ length: count }).map((_, i) => {
          const angle = (i / count) * 2 * Math.PI - Math.PI / 2;
          const leftPct = 50 + Math.cos(angle) * 56;
          const topPct = 50 + Math.sin(angle) * 56;
          return (
            <span
              key={i}
              style={{ left: `${leftPct}%`, top: `${topPct}%` }}
              className={`pointer-events-none absolute h-2.5 w-2.5 -translate-x-1/2 -translate-y-1/2 rounded-full ${chairClass} ring-1 ring-white`}
            />
          );
        })}
      </>
    );
  }

  const topCount = Math.ceil(count / 2);
  const bottomCount = Math.floor(count / 2);

  return (
    <>
      <div className="pointer-events-none absolute -top-2 inset-x-3 flex justify-evenly">
        {Array.from({ length: topCount }).map((_, i) => (
          <span
            key={`t-${i}`}
            className={`h-2 w-4 rounded-t-md ${chairClass} ring-1 ring-white`}
          />
        ))}
      </div>
      <div className="pointer-events-none absolute -bottom-2 inset-x-3 flex justify-evenly">
        {Array.from({ length: bottomCount }).map((_, i) => (
          <span
            key={`b-${i}`}
            className={`h-2 w-4 rounded-b-md ${chairClass} ring-1 ring-white`}
          />
        ))}
      </div>
    </>
  );
}

interface DragState {
  kind: "table" | "landmark";
  id: string;
  startClientX: number;
  startClientY: number;
  origX: number;
  origY: number;
  width: number;
  height: number;
}

export interface FloorPlanCanvasProps {
  tables: CafeTable[];
  landmarks: FloorLandmark[];
  liveSummaries?: TableLiveSummary[];
  floorName: string;
  editable?: boolean;
  snapToGrid?: boolean;
  zoom?: number;
  selectedTableId?: string | null;
  selectedLandmarkId?: string | null;
  guestHighlightTableId?: string | null;
  onSelectTable?: (table: CafeTable) => void;
  onSelectLandmark?: (landmark: FloorLandmark) => void;
  onMoveTable?: (tableId: string, x: number, y: number) => void;
  onMoveLandmark?: (landmarkId: string, x: number, y: number) => void;
  onClearSelection?: () => void;
}

export function FloorPlanCanvas({
  tables,
  landmarks,
  liveSummaries = [],
  floorName,
  editable = false,
  snapToGrid = true,
  zoom = 1,
  selectedTableId,
  selectedLandmarkId,
  guestHighlightTableId,
  onSelectTable,
  onSelectLandmark,
  onMoveTable,
  onMoveLandmark,
  onClearSelection,
}: FloorPlanCanvasProps) {
  const canvasRef = useRef<HTMLDivElement | null>(null);
  const [drag, setDrag] = useState<DragState | null>(null);
  const [dragMoved, setDragMoved] = useState(false);

  const floorTables = tables.filter((t) => t.floor === floorName);
  const floorLandmarks = landmarks.filter((l) => l.floor === floorName);

  function snap(val: number) {
    return snapToGrid ? Math.round(val / 20) * 20 : Math.round(val);
  }

  function handlePointerMove(e: React.PointerEvent<HTMLDivElement>) {
    if (!drag || !editable) return;
    const dx = (e.clientX - drag.startClientX) / zoom;
    const dy = (e.clientY - drag.startClientY) / zoom;
    if (Math.abs(dx) > 3 || Math.abs(dy) > 3) {
      setDragMoved(true);
    }
    const maxX = Math.max(0, CANVAS_WIDTH - drag.width);
    const maxY = Math.max(0, CANVAS_HEIGHT - drag.height);
    const nextX = Math.min(maxX, Math.max(0, snap(drag.origX + dx)));
    const nextY = Math.min(maxY, Math.max(0, snap(drag.origY + dy)));

    if (drag.kind === "table" && onMoveTable) {
      onMoveTable(drag.id, nextX, nextY);
    } else if (drag.kind === "landmark" && onMoveLandmark) {
      onMoveLandmark(drag.id, nextX, nextY);
    }
  }

  function handlePointerUp() {
    if (drag) {
      setDrag(null);
      setTimeout(() => setDragMoved(false), 30);
    }
  }

  return (
    <div className="w-full overflow-x-auto rounded-2xl border-2 border-[#B8DABF] bg-[#F7FAF5] p-3">
      <div
        style={{
          width: `${CANVAS_WIDTH * zoom}px`,
          height: `${CANVAS_HEIGHT * zoom}px`,
        }}
        className="relative mx-auto"
      >
        <div
          ref={canvasRef}
          onPointerMove={handlePointerMove}
          onPointerUp={handlePointerUp}
          onPointerLeave={handlePointerUp}
          onClick={(e) => {
            if (e.target === e.currentTarget && onClearSelection) {
              onClearSelection();
            }
          }}
          style={{
            width: `${CANVAS_WIDTH}px`,
            height: `${CANVAS_HEIGHT}px`,
            transform: `scale(${zoom})`,
            transformOrigin: "top left",
            backgroundImage:
              "radial-gradient(#B8DABF 1.25px, transparent 1.25px), linear-gradient(to right, rgba(184,218,191,0.22) 1px, transparent 1px), linear-gradient(to bottom, rgba(184,218,191,0.22) 1px, transparent 1px)",
            backgroundSize: "20px 20px, 100px 100px, 100px 100px",
          }}
          className={`relative select-none overflow-hidden rounded-2xl border-2 border-dashed border-[#8FC299] bg-[#FDFCF6] shadow-inner ${
            editable ? "touch-none" : "touch-pan-x touch-pan-y"
          }`}
        >
          {/* Watermark Floor Label */}
          <div className="pointer-events-none absolute left-3 top-2.5 z-0 rounded-full bg-white/80 px-2.5 py-0.5 text-[10px] font-extrabold uppercase tracking-wider text-[#5C7265]">
            Zona: {floorName} {editable ? "• Seret meja / elemen untuk menata" : ""}
          </div>

          {/* Room Landmarks / Architecture Elements */}
          {floorLandmarks.map((lm) => {
            const st = LANDMARK_STYLE[lm.kind] || LANDMARK_STYLE.wall;
            const isSel = selectedLandmarkId === lm.id;
            const isDraggingThis = drag?.kind === "landmark" && drag.id === lm.id;
            return (
              <div
                key={lm.id}
                onPointerDown={(e) => {
                  if (!editable) return;
                  e.stopPropagation();
                  (e.currentTarget as HTMLDivElement).setPointerCapture(e.pointerId);
                  onSelectLandmark?.(lm);
                  setDragMoved(false);
                  setDrag({
                    kind: "landmark",
                    id: lm.id,
                    startClientX: e.clientX,
                    startClientY: e.clientY,
                    origX: lm.pos_x,
                    origY: lm.pos_y,
                    width: lm.width,
                    height: lm.height,
                  });
                }}
                onClick={(e) => {
                  e.stopPropagation();
                  if (editable) onSelectLandmark?.(lm);
                }}
                style={{
                  left: `${lm.pos_x}px`,
                  top: `${lm.pos_y}px`,
                  width: `${lm.width}px`,
                  height: `${lm.height}px`,
                  transform: `rotate(${lm.rotation || 0}deg)`,
                }}
                className={`absolute z-10 flex items-center justify-center gap-1.5 rounded-xl border-2 px-2 text-center text-xs font-extrabold shadow-xs transition-shadow ${st.bg} ${st.border} ${st.text} ${
                  editable ? "cursor-grab active:cursor-grabbing" : "pointer-events-none"
                } ${isSel ? "ring-4 ring-[#EE6C4D]/50 shadow-md z-20" : ""} ${
                  isDraggingThis ? "opacity-90 shadow-xl" : ""
                }`}
              >
                <LandmarkIcon kind={lm.kind} />
                <span className="truncate leading-tight">{lm.label}</span>
              </div>
            );
          })}

          {/* Cafe Tables */}
          {floorTables.map((table) => {
            const summary = liveSummaries.find((s) => s.table_id === table.id);
            const isOccupiedPaid =
              table.status === "occupied" &&
              Boolean(summary?.session_id) &&
              (summary?.net_unpaid_total ?? 0) === 0;
            const meta = isOccupiedPaid
              ? OCCUPIED_PAID_STYLE
              : TABLE_STATUS_STYLE[table.status] || TABLE_STATUS_STYLE.available;
            const statusText =
              table.status === "occupied" && (summary?.net_unpaid_total ?? 0) > 0
                ? `Belum Bayar`
                : meta.label;
            const w = table.width || (table.shape === "round" ? 100 : table.shape === "booth" ? 152 : 120);
            const h = table.height || (table.shape === "round" ? 100 : 96);
            const x = table.pos_x <= 20 && table.pos_y <= 20 ? table.pos_x * 150 : table.pos_x;
            const y = table.pos_x <= 20 && table.pos_y <= 20 ? table.pos_y * 130 : table.pos_y;
            const isSel = selectedTableId === table.id;
            const isGuestTarget =
              Boolean(guestHighlightTableId) && guestHighlightTableId === table.id;
            const isGuestDimmed =
              Boolean(guestHighlightTableId) && guestHighlightTableId !== table.id;
            const isDraggingThis = drag?.kind === "table" && drag.id === table.id;

            const shapeCls =
              table.shape === "round"
                ? "rounded-full"
                : table.shape === "gazebo"
                ? "rounded-3xl border-[3px] border-double"
                : table.shape === "booth"
                ? "rounded-2xl border-b-[5px]"
                : "rounded-2xl";

            return (
              <div
                key={table.id}
                onPointerDown={(e) => {
                  if (!editable) return;
                  e.stopPropagation();
                  (e.currentTarget as HTMLDivElement).setPointerCapture(e.pointerId);
                  onSelectTable?.(table);
                  setDragMoved(false);
                  setDrag({
                    kind: "table",
                    id: table.id,
                    startClientX: e.clientX,
                    startClientY: e.clientY,
                    origX: x,
                    origY: y,
                    width: w,
                    height: h,
                  });
                }}
                onClick={(e) => {
                  e.stopPropagation();
                  if (!dragMoved) {
                    onSelectTable?.(table);
                  }
                }}
                style={{
                  left: `${x}px`,
                  top: `${y}px`,
                  width: `${w}px`,
                  height: `${h}px`,
                  transform: `rotate(${table.rotation || 0}deg)`,
                }}
                className={`absolute flex flex-col items-center justify-center border-2 p-2 text-center shadow-sm transition-all ${shapeCls} ${
                  isGuestTarget
                    ? "z-40 border-[#EE6C4D] bg-[#FEF5D4] ring-4 ring-[#EE6C4D]/55 shadow-xl scale-[1.06]"
                    : `z-20 ${meta.bg} ${meta.border}`
                } ${
                  isGuestDimmed ? "opacity-45" : ""
                } ${
                  editable
                    ? "cursor-grab active:cursor-grabbing"
                    : "cursor-pointer hover:scale-[1.03] hover:shadow-md"
                } ${isSel && !isGuestTarget ? "z-30 ring-4 ring-[#EE6C4D]/55 shadow-lg" : ""} ${
                  isDraggingThis ? "z-40 opacity-95 shadow-2xl" : ""
                }`}
              >
                <TableChairs
                  capacity={table.capacity}
                  shape={table.shape}
                  chairClass={isGuestTarget ? "bg-[#EE6C4D]" : meta.chair}
                />

                {/* Pulsing Beacon Pin for Reserved Guest Table Wayfinding */}
                {isGuestTarget && (
                  <span className="pointer-events-none absolute -top-3.5 left-1/2 -translate-x-1/2 whitespace-nowrap rounded-full bg-[#EE6C4D] px-2.5 py-0.5 text-[10px] font-extrabold uppercase tracking-wide text-white shadow-md animate-bounce">
                    MEJA ANDA
                  </span>
                )}

                {/* Live Timer Badge for Occupied Tables */}
                {!editable && table.status === "occupied" && summary?.session_id && (
                  <span
                    className={`pointer-events-none absolute -top-2.5 right-1 inline-flex items-center gap-0.5 rounded-full px-1.5 py-0.5 text-[9px] font-extrabold shadow-xs ${
                      summary.overstay_warning
                        ? "animate-pulse bg-[#DC2626] text-white"
                        : "bg-[#1F3A2B] text-white"
                    }`}
                  >
                    {summary.overstay_warning ? (
                      <AlertTriangle className="h-2.5 w-2.5" />
                    ) : (
                      <Clock className="h-2.5 w-2.5" />
                    )}
                    {summary.elapsed_minutes}m
                  </span>
                )}

                {/* Cleaning Sparkle Badge */}
                {!editable && table.status === "cleaning" && (
                  <span className="pointer-events-none absolute -top-2.5 right-1 inline-flex items-center gap-0.5 rounded-full bg-[#EA580C] px-1.5 py-0.5 text-[9px] font-extrabold text-white shadow-xs">
                    <Sparkles className="h-2.5 w-2.5" />
                    Bersih?
                  </span>
                )}

                <div className="flex items-center gap-1">
                  <span className={`h-2 w-2 rounded-full ${meta.dot}`} />
                  <span className="text-[10px] font-extrabold uppercase tracking-wide text-[#5C7265]">
                    {table.code}
                  </span>
                </div>
                <p className="font-display max-w-full truncate text-xs font-extrabold leading-tight text-[#1F3A2B] sm:text-sm">
                  {table.label}
                </p>
                <div className="mt-0.5 flex items-center gap-1 text-[10px] font-bold text-[#5C7265]">
                  <Users className="h-3 w-3" />
                  <span>{table.capacity}p</span>
                  <span>•</span>
                  <span className={meta.text}>{statusText}</span>
                </div>
                {!editable &&
                  table.status === "occupied" &&
                  summary &&
                  summary.net_unpaid_total > 0 && (
                    <span className="tabular-nums mt-0.5 rounded bg-white/85 px-1.5 text-[9px] font-extrabold text-[#DC2626]">
                      Rp{Math.round(summary.net_unpaid_total / 1000)}rb
                    </span>
                  )}

                {editable && isDraggingThis && (
                  <span className="pointer-events-none absolute -top-6 rounded-md bg-[#1F3A2B] px-1.5 py-0.5 text-[9px] font-mono text-white">
                    {x}, {y}
                  </span>
                )}
                {editable && isSel && !isDraggingThis && (
                  <span className="pointer-events-none absolute -right-2 -top-2 flex h-5 w-5 items-center justify-center rounded-full bg-[#EE6C4D] text-white shadow-xs">
                    <Move className="h-3 w-3" />
                  </span>
                )}
              </div>
            );
          })}

          {floorTables.length === 0 && floorLandmarks.length === 0 && (
            <div className="flex h-full flex-col items-center justify-center text-center text-xs text-[#5C7265]">
              <p className="font-bold">Zona &ldquo;{floorName}&rdquo; masih kosong.</p>
              {editable && (
                <p className="mt-1">
                  Klik tombol <strong>+ Meja</strong> atau <strong>+ Elemen Ruangan</strong> di atas untuk mulai mendesain denah.
                </p>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
