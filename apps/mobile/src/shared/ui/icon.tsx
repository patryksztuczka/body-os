import Svg, { Circle, Path } from "react-native-svg";

const paths = {
  today:
    "M12 3v2M12 19v2M4.6 4.6l1.4 1.4M18 18l1.4 1.4M3 12h2M19 12h2M4.6 19.4L6 18M18 6l1.4-1.4M16 12a4 4 0 1 1-8 0 4 4 0 0 1 8 0Z",
  analysis: "M4 19h16M5 15l4-4 3 3 6-7M15 7h3v3",
  body: "M9 21l1-7-3-1 1-5h8l1 5-3 1 1 7M12 6.5V8",
  training: "M6.5 7v10M17.5 7v10M3.5 10v4M20.5 10v4M6.5 12h11",
  account: "M5 20c1.2-3.2 3.9-5 7-5s5.8 1.8 7 5",
  check: "M5.5 12.5l4 4 9-9.5",
  plus: "M12 5v14M5 12h14",
  close: "M6.5 6.5l11 11M17.5 6.5l-11 11",
  watch: "M12 7.5v5.5M12 16.5v.01M12 3.5a8.5 8.5 0 1 0 0 17 8.5 8.5 0 0 0 0-17Z",
  alert: "M12 4 21 19.5H3L12 4ZM12 10v4.5M12 17.2v.01",
  clock: "M12 7.5V12l3 2M12 3.5a8.5 8.5 0 1 0 0 17 8.5 8.5 0 0 0 0-17Z",
  arrow: "M5 12h14M13 6l6 6-6 6",
  eye: "M2.5 12s3.5-6.5 9.5-6.5 9.5 6.5 9.5 6.5-3.5 6.5-9.5 6.5S2.5 12 2.5 12Z",
  eyeOff: "M2.5 12s3.5-6.5 9.5-6.5 9.5 6.5 9.5 6.5-3.5 6.5-9.5 6.5S2.5 12 2.5 12ZM4 4l16 16",
} as const;

export type IconName = keyof typeof paths;

type IconProps = {
  readonly name: IconName;
  readonly color: string;
  readonly size?: number;
};

export const Icon = ({ name, color, size = 22 }: IconProps) => (
  <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
    <Path
      d={paths[name]}
      stroke={color}
      strokeWidth={1.7}
      strokeLinecap="round"
      strokeLinejoin="round"
    />
    {name === "body" ? <Circle cx={12} cy={4} r={2} stroke={color} strokeWidth={1.7} /> : undefined}
    {name === "eye" || name === "eyeOff" ? (
      <Circle cx={12} cy={12} r={3} stroke={color} strokeWidth={1.7} />
    ) : undefined}
    {name === "account" ? (
      <Circle cx={12} cy={9} r={3.5} stroke={color} strokeWidth={1.7} />
    ) : undefined}
  </Svg>
);
