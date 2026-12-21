import React from "react";
import { Composition } from "remotion";
import { CmsTutorialVideo, TOTAL_DURATION_FRAMES, FPS } from "./CmsTutorialVideo";

export const RemotionRoot: React.FC = () => {
  return (
    <Composition
      id="CmsTutorial"
      component={CmsTutorialVideo}
      durationInFrames={TOTAL_DURATION_FRAMES}
      fps={FPS}
      width={1920}
      height={1080}
    />
  );
};
