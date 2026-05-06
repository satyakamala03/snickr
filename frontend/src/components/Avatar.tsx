import { Box, Text } from "@mantine/core";
import { colorFor, initialOf } from "../utils";
import { palette } from "../theme";

interface AvatarProps {
  id: number | string;
  name: string;
  size?: number;
  square?: boolean;
  online?: boolean;
}

export function ColorAvatar({ id, name, size = 36, square = false, online = false }: AvatarProps) {
  const bg = colorFor(id);
  return (
    <Box
      pos="relative"
      style={{
        width: size,
        height: size,
        background: bg,
        borderRadius: square ? size * 0.22 : "50%",
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        flexShrink: 0,
        color: "white",
        fontWeight: 700,
        fontSize: size * 0.4,
        lineHeight: 1,
        userSelect: "none",
      }}
    >
      {initialOf(name)}
      {online && (
        <Box
          pos="absolute"
          style={{
            right: -1,
            bottom: -1,
            width: size * 0.28,
            height: size * 0.28,
            background: palette.online,
            border: "2px solid white",
            borderRadius: "50%",
          }}
        />
      )}
    </Box>
  );
}
