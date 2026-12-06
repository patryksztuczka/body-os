import Svg, { Circle } from "react-native-svg";

const SIZE = 14;

const STROKE = 2;

const RADIUS = (SIZE - STROKE) / 2;

const CIRCUMFERENCE = 2 * Math.PI * RADIUS;

type CompletenessRingProps = {
  readonly completeness: number;
  readonly track: string;
  readonly fill: string;
};

export const CompletenessRing = ({ completeness, track, fill }: CompletenessRingProps) => {
  const share = Math.min(Math.max(completeness, 0), 1);

  return (
    <Svg width={SIZE} height={SIZE} viewBox={`0 0 ${SIZE} ${SIZE}`}>
      <Circle
        cx={SIZE / 2}
        cy={SIZE / 2}
        r={RADIUS}
        stroke={track}
        strokeWidth={STROKE}
        fill="none"
      />
      {share > 0 ? (
        <Circle
          cx={SIZE / 2}
          cy={SIZE / 2}
          r={RADIUS}
          stroke={fill}
          strokeWidth={STROKE}
          strokeLinecap="round"
          strokeDasharray={`${CIRCUMFERENCE} ${CIRCUMFERENCE}`}
          strokeDashoffset={CIRCUMFERENCE * (1 - share)}
          transform={`rotate(-90 ${SIZE / 2} ${SIZE / 2})`}
          fill="none"
        />
      ) : undefined}
    </Svg>
  );
};
