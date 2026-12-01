export function Logo({
  size = 36,
  variant = "dark",
  horizontal = false,
}: {
  size?: number;
  variant?: "dark" | "light";
  horizontal?: boolean;
}) {
  return (
    <img
      src="/images/logo/VoiceBook-Secondary-Stacked-Light.svg"
      alt="VoiceBook"
      width={horizontal ? size * 2.5 : size}
      height={size}
      style={{ display: "block" }}
    />
  );
}
