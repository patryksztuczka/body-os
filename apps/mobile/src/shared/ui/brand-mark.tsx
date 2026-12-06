import { useId } from "react";
import Svg, {
  Circle,
  ClipPath,
  Defs,
  G,
  LinearGradient,
  Path,
  RadialGradient,
  Rect,
  Stop,
} from "react-native-svg";

export const BrandMark = ({ size }: { readonly size: number }) => {
  const id = useId();
  const face = `${id}-face`;
  const blush = `${id}-blush`;
  const shade = `${id}-shade`;
  const lens = `${id}-lens`;

  return (
    <Svg width={size} height={size} viewBox="0 0 512 512">
      <Defs>
        <LinearGradient id={face} x1="512" y1="0" x2="0" y2="512" gradientUnits="userSpaceOnUse">
          <Stop offset="0" stopColor="#c3bae9" />
          <Stop offset="0.24" stopColor="#8598d9" />
          <Stop offset="0.62" stopColor="#4964a7" />
          <Stop offset="1" stopColor="#3d549d" />
        </LinearGradient>
        <RadialGradient id={blush} cx="400" cy="92" r="230" gradientUnits="userSpaceOnUse">
          <Stop offset="0" stopColor="#f6cce6" stopOpacity="0.75" />
          <Stop offset="1" stopColor="#f6cce6" stopOpacity="0" />
        </RadialGradient>
        <RadialGradient id={shade} cx="256" cy="470" r="300" gradientUnits="userSpaceOnUse">
          <Stop offset="0" stopColor="#1b2236" stopOpacity="0.35" />
          <Stop offset="1" stopColor="#1b2236" stopOpacity="0" />
        </RadialGradient>
        <ClipPath id={lens}>
          <Circle cx="256" cy="256" r="112" />
        </ClipPath>
      </Defs>
      <Rect width="512" height="512" rx="116" fill={`url(#${face})`} />
      <Rect width="512" height="512" rx="116" fill={`url(#${blush})`} />
      <Rect width="512" height="512" rx="116" fill={`url(#${shade})`} />
      <Circle cx="256" cy="256" r="148" fill="none" stroke="#fdfdff" strokeWidth="32" />
      <G clipPath={`url(#${lens})`}>
        <Rect x="140" y="140" width="232" height="232" fill="#fdfdff" fillOpacity="0.2" />
        <Path
          d="M130 262 C172 214 214 214 256 256 S340 298 382 250 L382 382 L130 382 Z"
          fill="#fdfdff"
        />
      </G>
    </Svg>
  );
};
