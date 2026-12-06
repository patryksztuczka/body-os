import Svg, { Circle, Path } from "react-native-svg";

import { palette } from "../../../shared/ui/palette.ts";

export const PasswordVisibilityIcon = ({ shown }: { readonly shown: boolean }) => (
  <Svg width={20} height={20} viewBox="0 0 24 24" fill="none">
    <Path
      d="M2.5 12s3.5-6.5 9.5-6.5 9.5 6.5 9.5 6.5-3.5 6.5-9.5 6.5S2.5 12 2.5 12Z"
      stroke={palette.inkSecondary}
      strokeWidth={1.7}
      strokeLinejoin="round"
    />
    <Circle cx={12} cy={12} r={3} stroke={palette.inkSecondary} strokeWidth={1.7} />
    {shown ? (
      <Path d="M4 4l16 16" stroke={palette.inkSecondary} strokeWidth={1.7} strokeLinecap="round" />
    ) : undefined}
  </Svg>
);
