import { assetRegistry } from "./asset-registry";
import type { ITrackItem } from "@designcombo/types";

export class Compositor {
  private ctx: CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D;
  private width: number;
  private height: number;

  constructor(
    ctx: CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D,
    width: number,
    height: number
  ) {
    this.ctx = ctx;
    this.width = width;
    this.height = height;
  }

  public setDimensions(w: number, h: number) {
    this.width = w;
    this.height = h;
  }

  public async renderFrame(
    timeMs: number,
    activeItems: ITrackItem[],
    background: { type: string; value: string }
  ) {
    // 1. Clear and draw background
    this.ctx.clearRect(0, 0, this.width, this.height);
    
    if (background.type === "color") {
      this.ctx.fillStyle = background.value || "#000000";
      this.ctx.fillRect(0, 0, this.width, this.height);
    } else if (background.type === "image" && background.value) {
      // Background image not fully implemented here yet
      this.ctx.fillStyle = "#000000";
      this.ctx.fillRect(0, 0, this.width, this.height);
    }

    // 2. Sort items by z-index/track
    // Assuming activeItems are already ordered or we can order them here.
    // In designcombo, tracks order dictates z-index (bottom to top).
    // Let's assume they are already sorted by the caller based on track structure.

    // 3. Draw each item
    for (const item of activeItems) {
      if (item.type === "audio") continue; // Audio is handled by PlaybackEngine
      
      this.ctx.save();
      
      const { details } = item;
      if (!details) {
        this.ctx.restore();
        continue;
      }

      const left = parseFloat(details.left || "0");
      const top = parseFloat(details.top || "0");
      const width = parseFloat(details.width || "0");
      const height = parseFloat(details.height || "0");
      const rotation = parseFloat(details.rotation || "0");
      const opacity = parseFloat(details.opacity || "100") / 100;
      
      // Apply transforms
      this.ctx.globalAlpha = opacity;
      
      // Move to center of element to rotate
      const cx = left + width / 2;
      const cy = top + height / 2;
      
      this.ctx.translate(cx, cy);
      this.ctx.rotate((rotation * Math.PI) / 180);
      this.ctx.translate(-cx, -cy);

      if (item.type === "video" || item.type === "image") {
        const src = details.src;
        if (src) {
          const asset = assetRegistry.get(src);
          if (asset && (asset.type === "video" || asset.type === "image")) {
            try {
              this.ctx.drawImage(asset.element as any, left, top, width, height);
            } catch (err) {
              // Canvas can throw if video has no data yet
              console.warn("Failed to draw media", err);
            }
          }
        }
      } else if (item.type === "text" || item.type === "caption") {
        const text = details.text || "";
        const fontSize = parseFloat(details.fontSize || "48");
        const fontFamily = details.fontFamily || "Arial";
        const color = details.color || "#ffffff";
        const textAlign = details.textAlign || "center";
        const fontWeight = details.fontWeight || "normal";
        const strokeColor = details.strokeColor;
        const strokeWidth = parseFloat(details.strokeWidth || "0");
        
        this.ctx.font = `${fontWeight} ${fontSize}px ${fontFamily}`;
        this.ctx.fillStyle = color;
        this.ctx.textAlign = textAlign as CanvasTextAlign;
        this.ctx.textBaseline = "middle";

        // Multiline text handling
        const lines = text.split("\n");
        const lineHeight = fontSize * 1.2;
        let startY = top + height / 2 - (lines.length * lineHeight) / 2 + lineHeight / 2;
        
        // Alignment X
        let drawX = cx; // center
        if (textAlign === "left") drawX = left;
        if (textAlign === "right") drawX = left + width;

        for (const line of lines) {
          if (strokeColor && strokeWidth > 0) {
            this.ctx.strokeStyle = strokeColor;
            this.ctx.lineWidth = strokeWidth;
            this.ctx.strokeText(line, drawX, startY);
          }
          this.ctx.fillText(line, drawX, startY);
          startY += lineHeight;
        }
      }

      this.ctx.restore();
    }
  }
}
