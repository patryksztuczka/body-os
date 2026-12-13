import Svg, { Circle, Path } from "react-native-svg";

const paths = {
  today:
    "M12 3v2M12 19v2M4.6 4.6l1.4 1.4M18 18l1.4 1.4M3 12h2M19 12h2M4.6 19.4L6 18M18 6l1.4-1.4M16 12a4 4 0 1 1-8 0 4 4 0 0 1 8 0Z",
  analysis: "M4 19h16M5 15l4-4 3 3 6-7M15 7h3v3",
  body: "M9 21l1-7-3-1 1-5h8l1 5-3 1 1 7M12 6.5V8",
  training: "M6.5 7v10M17.5 7v10M3.5 10v4M20.5 10v4M6.5 12h11",
  food: "M7 3v8M4.5 3v5a2.5 2.5 0 0 0 5 0V3M7 11v10M17 21V3c-2.2 1.2-3.5 3.6-3.5 7v3H17",
  account: "M5 20c1.2-3.2 3.9-5 7-5s5.8 1.8 7 5",
  check: "M5.5 12.5l4 4 9-9.5",
  plus: "M12 5v14M5 12h14",
  minus: "M5 12h14",
  back: "M15 5l-7 7 7 7",
  forward: "M9 5l7 7-7 7",
  more: "M6 12a.5.5 0 1 1-1 0 .5.5 0 0 1 1 0ZM12.5 12a.5.5 0 1 1-1 0 .5.5 0 0 1 1 0ZM19 12a.5.5 0 1 1-1 0 .5.5 0 0 1 1 0Z",
  up: "M5 15l7-7 7 7",
  down: "M5 9l7 7 7-7",
  wristwatch:
    "M12 9.2V12l1.9 1.2M12 6.5a5.5 5.5 0 1 0 0 11 5.5 5.5 0 0 0 0-11ZM9 7.2l.7-3.7h4.6l.7 3.7M9 16.8l.7 3.7h4.6l.7-3.7",
  calendar:
    "M6.5 5.5h11A2.5 2.5 0 0 1 20 8v9.5a2.5 2.5 0 0 1-2.5 2.5h-11A2.5 2.5 0 0 1 4 17.5V8a2.5 2.5 0 0 1 2.5-2.5ZM4 10h16M8.5 3.5v4M15.5 3.5v4",
  edit: "M4.5 19.5l1-4L16 5a2.1 2.1 0 0 1 3 3L8.5 18.5l-4 1ZM14 7l3 3",
  trash: "M4.5 7h15M9.5 7V4.5h5V7M6.5 7l1 13h9l1-13M10 11v5.5M14 11v5.5",
  star: "M12 3.8l2.5 5.2 5.7.7-4.2 3.9 1.1 5.6L12 16.5l-5.1 2.7 1.1-5.6-4.2-3.9 5.7-.7L12 3.8Z",
  lock: "M7 11V8a5 5 0 0 1 10 0v3M5.5 11h13v9h-13v-9Z",
  close: "M6.5 6.5l11 11M17.5 6.5l-11 11",
  watch: "M12 7.5v5.5M12 16.5v.01M12 3.5a8.5 8.5 0 1 0 0 17 8.5 8.5 0 0 0 0-17Z",
  alert: "M12 4 21 19.5H3L12 4ZM12 10v4.5M12 17.2v.01",
  clock: "M12 7.5V12l3 2M12 3.5a8.5 8.5 0 1 0 0 17 8.5 8.5 0 0 0 0-17Z",
  arrow: "M5 12h14M13 6l6 6-6 6",
  eye: "M2.5 12s3.5-6.5 9.5-6.5 9.5 6.5 9.5 6.5-3.5 6.5-9.5 6.5S2.5 12 2.5 12Z",
  eyeOff: "M2.5 12s3.5-6.5 9.5-6.5 9.5 6.5 9.5 6.5-3.5 6.5-9.5 6.5S2.5 12 2.5 12ZM4 4l16 16",
  search: "M17.5 11a6.5 6.5 0 1 1-13 0 6.5 6.5 0 0 1 13 0ZM16 16l4.5 4.5",
  barcode:
    "M3.5 8V5.5a2 2 0 0 1 2-2H8M16 3.5h2.5a2 2 0 0 1 2 2V8M20.5 16v2.5a2 2 0 0 1-2 2H16M8 20.5H5.5a2 2 0 0 1-2-2V16M7.5 8v8M10.5 8v8M13.5 8v8M16.5 8v8",
  label:
    "M7.5 3.5h9A2.5 2.5 0 0 1 19 6v12a2.5 2.5 0 0 1-2.5 2.5h-9A2.5 2.5 0 0 1 5 18V6a2.5 2.5 0 0 1 2.5-2.5ZM8.5 8h7M8.5 11.5h7M8.5 15h4",
  history: "M4 12a8 8 0 1 0 2.4-5.7M4 4.5v4h4M12 8v4.5l3 1.8",
  torch: "M8 3h8l-1.5 6h-5ZM9.5 9h5v11a2.5 2.5 0 0 1-5 0ZM12 13v2",
  wifiOff:
    "M3 3l18 18M2.5 8.8a15 15 0 0 1 4-2.6M10.5 5.1A15 15 0 0 1 21.5 8.8M5.5 12.3a10 10 0 0 1 3.7-2.1M14.8 10.2a10 10 0 0 1 3.7 2.1M8.8 15.7a5 5 0 0 1 6.4 0M12 19.5v.01",
  cameraOff: "M3 3l18 18M9 5h6l1.5 2H19a2 2 0 0 1 2 2v8M17 19H5a2 2 0 0 1-2-2V9a2 2 0 0 1 2-2h2",
  male: "M15.5 14a5.5 5.5 0 1 1-11 0 5.5 5.5 0 0 1 11 0ZM14 10l6-6M15 4h5v5",
  female: "M17.5 9a5.5 5.5 0 1 1-11 0 5.5 5.5 0 0 1 11 0ZM12 14.5V21M9 18h6",
  notFound: "M17.5 11a6.5 6.5 0 1 1-13 0 6.5 6.5 0 0 1 13 0ZM16 16l4.5 4.5M8.5 11h5",
  coffee:
    "M4.5 9h11.5v5a5 5 0 0 1-5 5h-1.5a5 5 0 0 1-5-5ZM16 10.5h1.5a2.5 2.5 0 0 1 0 5H16M8 3.5c-.6.8.6 1.6 0 2.5M11.5 3.5c-.6.8.6 1.6 0 2.5",
  alcohol: "M7.5 3.5h9l-.5 4.8a4 4 0 0 1-8 0ZM12 12.5v7M8.5 20.5h7",
  drop: "M12 3.5s-6 6.6-6 11a6 6 0 0 0 12 0c0-4.4-6-11-6-11Z",
  refresh:
    "M4.5 12a7.5 7.5 0 0 1 12.8-5.3L19.5 9M19.5 4.5V9H15M19.5 12a7.5 7.5 0 0 1-12.8 5.3L4.5 15M4.5 19.5V15H9",
  run: "M16.3 4.5a1.8 1.8 0 1 1-3.6 0 1.8 1.8 0 0 1 3.6 0ZM8 21l3.2-5.2 3 2.2V22M6 11.5l3.2-3.2h4.3l2.5 3.6 3 .6M11.2 15.8l2.3-7.5",
  walk: "M14.3 4.5a1.8 1.8 0 1 1-3.6 0 1.8 1.8 0 0 1 3.6 0ZM9 22l2.4-6.5 2.6 2.3V22M8.5 12.5l1.8-4.2h3l2.4 4M11.4 15.5l1.4-7.2",
  ride: "M9.1 16.5a3.6 3.6 0 1 1-7.2 0 3.6 3.6 0 0 1 7.2 0ZM22.1 16.5a3.6 3.6 0 1 1-7.2 0 3.6 3.6 0 0 1 7.2 0ZM5.5 16.5l4-7h6l3 7M9.5 9.5l3 7h-7M14 6.5h2.5",
  swim: "M19.3 7.5a1.8 1.8 0 1 1-3.6 0 1.8 1.8 0 0 1 3.6 0ZM5.5 13l4.5-4.5 3.5 3 2.5-1.5M3 16.5c1.5 0 1.5-1 3-1s1.5 1 3 1 1.5-1 3-1 1.5 1 3 1 1.5-1 3-1 1.5 1 3 1M3 20c1.5 0 1.5-1 3-1s1.5 1 3 1 1.5-1 3-1 1.5 1 3 1 1.5-1 3-1 1.5 1 3 1",
  activity: "M3 12h4l2.5-6 5 12 2.5-6H21",
} as const;

export type IconName = keyof typeof paths;

type IconProps = {
  readonly name: IconName;
  readonly color: string;
  readonly size?: number;
  readonly filled?: boolean;
};

export const Icon = ({ name, color, size = 22, filled = false }: IconProps) => (
  <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
    <Path
      d={paths[name]}
      fill={filled ? color : "none"}
      stroke={color}
      strokeWidth={1.7}
      strokeLinecap="round"
      strokeLinejoin="round"
    />
    {name === "body" ? <Circle cx={12} cy={4} r={2} stroke={color} strokeWidth={1.7} /> : undefined}
    {name === "eye" || name === "eyeOff" ? (
      <Circle cx={12} cy={12} r={3} stroke={color} strokeWidth={1.7} />
    ) : undefined}
    {name === "cameraOff" ? (
      <Circle cx={12} cy={13} r={3} stroke={color} strokeWidth={1.7} />
    ) : undefined}
    {name === "account" ? (
      <Circle cx={12} cy={9} r={3.5} stroke={color} strokeWidth={1.7} />
    ) : undefined}
  </Svg>
);
