export type AssetType = "video" | "image" | "audio";

export interface LoadedAsset {
  type: AssetType;
  element: HTMLVideoElement | HTMLImageElement | HTMLAudioElement;
  width?: number;
  height?: number;
  duration?: number;
}

class AssetRegistry {
  private assets = new Map<string, LoadedAsset>();
  private loadingPromises = new Map<string, Promise<LoadedAsset>>();

  public async loadVideo(url: string): Promise<LoadedAsset> {
    if (this.assets.has(url)) return this.assets.get(url)!;
    if (this.loadingPromises.has(url)) return this.loadingPromises.get(url)!;

    const promise = new Promise<LoadedAsset>((resolve, reject) => {
      const video = document.createElement("video");
      video.crossOrigin = "anonymous";
      video.src = url;
      video.preload = "auto";
      video.muted = true;
      video.playsInline = true;
      video.onloadedmetadata = () => {
        resolve({
          type: "video",
          element: video,
          width: video.videoWidth,
          height: video.videoHeight,
          duration: video.duration,
        });
      };
      video.onerror = () => reject(new Error(`Failed to load video: ${url}`));
    });

    this.loadingPromises.set(url, promise);
    const loaded = await promise;
    this.assets.set(url, loaded);
    this.loadingPromises.delete(url);
    return loaded;
  }

  public async loadImage(url: string): Promise<LoadedAsset> {
    if (this.assets.has(url)) return this.assets.get(url)!;
    if (this.loadingPromises.has(url)) return this.loadingPromises.get(url)!;

    const promise = new Promise<LoadedAsset>((resolve, reject) => {
      const img = new Image();
      img.crossOrigin = "anonymous";
      img.onload = () => {
        resolve({
          type: "image",
          element: img,
          width: img.width,
          height: img.height,
        });
      };
      img.onerror = () => reject(new Error(`Failed to load image: ${url}`));
      img.src = url;
    });

    this.loadingPromises.set(url, promise);
    const loaded = await promise;
    this.assets.set(url, loaded);
    this.loadingPromises.delete(url);
    return loaded;
  }

  public async loadAudio(url: string): Promise<LoadedAsset> {
    if (this.assets.has(url)) return this.assets.get(url)!;
    if (this.loadingPromises.has(url)) return this.loadingPromises.get(url)!;

    const promise = new Promise<LoadedAsset>((resolve, reject) => {
      const audio = document.createElement("audio");
      audio.crossOrigin = "anonymous";
      audio.src = url;
      audio.preload = "auto";
      audio.onloadedmetadata = () => {
        resolve({
          type: "audio",
          element: audio,
          duration: audio.duration,
        });
      };
      audio.onerror = () => reject(new Error(`Failed to load audio: ${url}`));
    });

    this.loadingPromises.set(url, promise);
    const loaded = await promise;
    this.assets.set(url, loaded);
    this.loadingPromises.delete(url);
    return loaded;
  }

  public get(url: string): LoadedAsset | undefined {
    return this.assets.get(url);
  }

  public getAllMedia(): (HTMLVideoElement | HTMLAudioElement)[] {
    const media: (HTMLVideoElement | HTMLAudioElement)[] = [];
    for (const asset of Array.from(this.assets.values())) {
      if (asset.type === "video" || asset.type === "audio") {
        media.push(asset.element as HTMLVideoElement | HTMLAudioElement);
      }
    }
    return media;
  }

  public clear() {
    this.assets.clear();
    this.loadingPromises.clear();
  }
}

export const assetRegistry = new AssetRegistry();
