import React, { useEffect, useRef, useState } from "react";
import useStore from "../store/use-store";
import { playbackEngine } from "@/lib/engine/playback";
import { Compositor } from "@/lib/engine/compositor";
import { assetRegistry } from "@/lib/engine/asset-registry";

const Player = () => {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const { size, background, duration, fps, trackItemsMap } = useStore();
  const compositorRef = useRef<Compositor | null>(null);

  // Initialize playback engine dimensions and duration
  useEffect(() => {
    playbackEngine.init(duration, fps);
  }, [duration, fps]);

  // Preload assets for the current timeline to ensure smooth playback
  useEffect(() => {
    const loadAssets = async () => {
      const items = Object.values(trackItemsMap);
      for (const item of items) {
        if (!item.details?.src) continue;
        const src = item.details.src;
        if (item.type === "video") {
          await assetRegistry.loadVideo(src).catch(console.error);
        } else if (item.type === "image") {
          await assetRegistry.loadImage(src).catch(console.error);
        } else if (item.type === "audio") {
          await assetRegistry.loadAudio(src).catch(console.error);
        }
      }
    };
    loadAssets();
  }, [trackItemsMap]);

  useEffect(() => {
    if (!canvasRef.current) return;
    
    const ctx = canvasRef.current.getContext("2d");
    if (!ctx) return;

    if (!compositorRef.current) {
      compositorRef.current = new Compositor(ctx, size.width, size.height);
    } else {
      compositorRef.current.setDimensions(size.width, size.height);
    }

    // Subscribe to playback engine
    const unsubscribe = playbackEngine.onRender((timeMs) => {
      if (!compositorRef.current) return;
      
      const store = useStore.getState();
      const activeItems = Object.values(store.trackItemsMap).filter((item) => {
        const start = item.display?.from ?? 0;
        const end = item.display?.to ?? store.duration;
        return timeMs >= start && timeMs <= end;
      });

      compositorRef.current.renderFrame(timeMs, activeItems, store.background);
    });

    return () => {
      unsubscribe();
    };
  }, [size]);

  // Render when background changes
  useEffect(() => {
    if (playbackEngine.getState() === "paused") {
      playbackEngine.seek(playbackEngine.getCurrentTime());
    }
  }, [background]);

  return (
    <div
      style={{
        width: "100%",
        height: "100%",
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        background: "#1e1e1e",
        overflow: "hidden",
      }}
    >
      <canvas
        ref={canvasRef}
        width={size.width}
        height={size.height}
        style={{
          width: "100%",
          height: "100%",
          objectFit: "contain",
          boxShadow: "0 4px 6px -1px rgb(0 0 0 / 0.1), 0 2px 4px -2px rgb(0 0 0 / 0.1)"
        }}
      />
    </div>
  );
};

export default Player;
