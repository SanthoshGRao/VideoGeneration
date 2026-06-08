import { useLayoutEffect } from "react";
import { getInputProps, useVideoConfig } from "remotion";
import Composition from "../_designcombo/editor/player/composition";
import useStore from "../_designcombo/editor/store/use-store";

export function RemotionRoot() {
  const inputProps = getInputProps();
  const { fps, width, height } = useVideoConfig();
  const setState = useStore((s) => s.setState);

  const {
    background,
    duration,
    trackItemIds,
    trackItemsMap,
    transitionsMap,
  } = inputProps;

  useLayoutEffect(() => {
    setState({
      trackItemIds,
      trackItemsMap,
      transitionsMap,
      fps,
      size: { width, height },
      duration: duration ?? 1000,
      background: background ?? {
        type: "color",
        value: "transparent",
      },
    });
  }, [background, duration, fps, height, setState, trackItemIds, trackItemsMap, transitionsMap, width]);

  return <Composition />;
}
