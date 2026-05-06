import { Box, Title, Text, Button } from "@mantine/core";
import { Link } from "react-router-dom";

export function NotFoundPage() {
  return (
    <Box
      style={{
        minHeight: "100vh",
        display: "flex",
        flexDirection: "column",
        alignItems: "center",
        justifyContent: "center",
        gap: 12,
      }}
    >
      <Title>404</Title>
      <Text c="dimmed">This page does not exist.</Text>
      <Button component={Link} to="/dashboard" variant="light">
        Go to dashboard
      </Button>
    </Box>
  );
}
