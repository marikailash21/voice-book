"use client";

export function VoiceBookSymbol({
  size = 36,
  variant = "dark",
}: {
  size?: number;
  variant?: "dark" | "light";
}) {
  const isDark = variant === "dark";
  const ink = isDark ? "#087F70" : "#FFFFFF";
  const accent = "#F2A541";
  const bg = isDark ? "#F7F8F4" : "#087F70";

  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 240 220"
      fill="none"
      role="img"
      aria-label="VoiceBook"
    >
      <rect width="240" height="220" rx="44" fill={bg} />
      <g transform="translate(0,0) scale(1)">
        <path
          d="M34 48 Q42 26 62 26 H178 Q198 26 206 48 L214 66 Q216 80 202 84 Q190 86 182 74 Q174 88 160 88 Q146 88 138 74 Q130 88 116 88 Q102 88 94 74 Q86 88 72 88 Q58 88 50 74 Q42 86 28 84 Q14 82 18 66 Z"
          fill={ink}
        />
        <path d="M70 27 H100 L91 83 Q82 91 70 86 Q57 82 59 69 Z" fill={accent} />
        <path d="M140 27 H170 L181 69 Q183 82 170 86 Q158 91 149 83 Z" fill={accent} />
        <path
          d="M32 91 V174 Q32 181 40 181 H200 Q208 181 208 174 V91"
          fill="none"
          stroke={ink}
          strokeWidth="9"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
        <path
          d="M36 171 Q78 151 120 184 Q162 151 204 171"
          fill="none"
          stroke={ink}
          strokeWidth="9"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
        <path
          d="M120 184 V195"
          stroke={ink}
          strokeWidth="8"
          strokeLinecap="round"
        />
        <path
          d="M161 179 V211 L177 201 L193 211 V176"
          fill={accent}
        />
        <rect x="101" y="101" width="38" height="61" rx="19" fill={isDark ? "#FFFFFF" : "#087F70"} />
        <path
          d="M91 137 Q91 169 120 169 Q149 169 149 137"
          fill="none"
          stroke={isDark ? "#FFFFFF" : "#087F70"}
          strokeWidth="7"
          strokeLinecap="round"
        />
        <path
          d="M120 169 V181 M104 184 H136"
          stroke={isDark ? "#FFFFFF" : "#087F70"}
          strokeWidth="7"
          strokeLinecap="round"
        />
        <path
          d="M75 117 V145 M62 126 V138 M165 117 V145 M178 126 V138"
          stroke={accent}
          strokeWidth="7"
          strokeLinecap="round"
        />
      </g>
    </svg>
  );
}

export function VoiceBookHorizontal({
  width = 200,
  height = 55,
  variant = "dark",
}: {
  width?: number;
  height?: number;
  variant?: "dark" | "light";
}) {
  const isDark = variant === "dark";
  const ink = isDark ? "#087F70" : "#FFFFFF";
  const accent = "#F2A541";
  const textDark = "#172D35";

  return (
    <svg
      width={width}
      height={height}
      viewBox="0 0 1200 330"
      fill="none"
      role="img"
      aria-label="VoiceBook"
    >
      <g transform="translate(20,32) scale(1.18)">
        <path
          d="M34 48 Q42 26 62 26 H178 Q198 26 206 48 L214 66 Q216 80 202 84 Q190 86 182 74 Q174 88 160 88 Q146 88 138 74 Q130 88 116 88 Q102 88 94 74 Q86 88 72 88 Q58 88 50 74 Q42 86 28 84 Q14 82 18 66 Z"
          fill={ink}
        />
        <path d="M70 27 H100 L91 83 Q82 91 70 86 Q57 82 59 69 Z" fill={accent} />
        <path d="M140 27 H170 L181 69 Q183 82 170 86 Q158 91 149 83 Z" fill={accent} />
        <path
          d="M32 91 V174 Q32 181 40 181 H200 Q208 181 208 174 V91"
          fill="none"
          stroke={ink}
          strokeWidth="9"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
        <path
          d="M36 171 Q78 151 120 184 Q162 151 204 171"
          fill="none"
          stroke={ink}
          strokeWidth="9"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
        <path
          d="M120 184 V195"
          stroke={ink}
          strokeWidth="8"
          strokeLinecap="round"
        />
        <path
          d="M161 179 V211 L177 201 L193 211 V176"
          fill={accent}
        />
        <rect x="101" y="101" width="38" height="61" rx="19" fill={isDark ? "#FFFFFF" : "#087F70"} />
        <path
          d="M91 137 Q91 169 120 169 Q149 169 149 137"
          fill="none"
          stroke={isDark ? "#FFFFFF" : "#087F70"}
          strokeWidth="7"
          strokeLinecap="round"
        />
        <path
          d="M120 169 V181 M104 184 H136"
          stroke={isDark ? "#FFFFFF" : "#087F70"}
          strokeWidth="7"
          strokeLinecap="round"
        />
        <path
          d="M75 117 V145 M62 126 V138 M165 117 V145 M178 126 V138"
          stroke={accent}
          strokeWidth="7"
          strokeLinecap="round"
        />
      </g>
      <path
        d="M315 62 V270"
        stroke="#D6DEDA"
        strokeWidth="4"
        strokeLinecap="round"
      />
      <text x="365" y="175" fontFamily="Inter, Arial, sans-serif" fontSize="112" fontWeight="750" letterSpacing="-2">
        <tspan fill={ink}>Voice</tspan>
        <tspan fill={accent}>Book</tspan>
      </text>
      <text
        x="370"
        y="235"
        fontFamily="Inter, Arial, sans-serif"
        fontSize="31"
        fontWeight="500"
        fill={isDark ? "#FFFFFF" : textDark}
      >
        Your Business. Your Voice. Your Books.
      </text>
    </svg>
  );
}
