import React, { useMemo, useEffect, useState } from "react";
import { Stage, Layer, Text } from "react-konva";
import { useCurrentFrame } from "remotion";
import type { IText } from "@designcombo/types";

interface KonvaTextProps {
	id: string;
	details: IText["details"];
	width: number;
	height: number;
	editable: boolean;
	fps: number;
	durationInFrames: number;
}

export default function KonvaText({
	id,
	details,
	width,
	height,
	editable,
	fps,
	durationInFrames,
}: KonvaTextProps) {
	const frame = useCurrentFrame();
	const [fontLoaded, setFontLoaded] = useState(false);

	// Basic Konva text properties mapped from DOM styles
	const fontFamily = details.fontFamily || "Inter";
	const fontSize = details.fontSize || 40;
	const fill = details.color || "#ffffff";
	const text = details.text || "";
	
	// Stroke mapping
	const strokeEnabled = details.stroke?.enabled || false;
	const strokeColor = details.stroke?.color || "#000000";
	const strokeWidth = details.stroke?.width || 0;

	// Shadow mapping
	const shadowEnabled = details.shadow?.enabled || false;
	const shadowColor = details.shadow?.color || "rgba(0,0,0,0.5)";
	const shadowBlur = details.shadow?.blur || 0;
	const shadowOffsetX = details.shadow?.offsetX || 0;
	const shadowOffsetY = details.shadow?.offsetY || 0;

	const letterSpacing = details.letterSpacing || 0;
	const lineHeight = details.lineHeight || 1.2;

	useEffect(() => {
		// Ensure font is fully loaded in DOM before Konva tries to measure/draw it on canvas
		document.fonts.load(`${fontSize}px ${fontFamily}`).then(() => {
			setFontLoaded(true);
		});
	}, [fontFamily, fontSize]);

	if (!fontLoaded && fontFamily !== "Inter") {
		return null; // Avoid canvas flash of unstyled text
	}

	return (
		<Stage width={width} height={height} style={{ width: "100%", height: "100%" }}>
			<Layer>
				<Text
					text={text}
					fontSize={fontSize}
					fontFamily={fontFamily}
					fill={fill}
					width={width}
					height={height}
					align={details.textAlign || "center"}
					verticalAlign="middle"
					stroke={strokeEnabled ? strokeColor : undefined}
					strokeWidth={strokeEnabled ? strokeWidth : 0}
					shadowColor={shadowEnabled ? shadowColor : undefined}
					shadowBlur={shadowEnabled ? shadowBlur : 0}
					shadowOffsetX={shadowEnabled ? shadowOffsetX : 0}
					shadowOffsetY={shadowEnabled ? shadowOffsetY : 0}
					letterSpacing={letterSpacing}
					lineHeight={lineHeight}
					fontStyle={details.fontWeight || "normal"}
					textDecoration={details.textDecoration || ""}
				/>
			</Layer>
		</Stage>
	);
}
