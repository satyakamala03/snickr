import { Outlet } from "react-router-dom";
import { Box } from "@mantine/core";
import { WorkspaceRail } from "../components/WorkspaceRail";
import { palette } from "../theme";

export function RailLayout() {
  return (
    <Box style={{ display: "flex", height: "100vh", background: palette.pageBg }}>
      <WorkspaceRail />
      <Box style={{ flex: 1, display: "flex", minWidth: 0 }}>
        <Outlet />
      </Box>
    </Box>
  );
}
