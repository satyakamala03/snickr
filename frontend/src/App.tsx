import { Routes, Route, Navigate } from "react-router-dom";
import { RailLayout } from "./layouts/RailLayout";
import { WorkspaceLayout } from "./layouts/WorkspaceLayout";
import { RequireAuth } from "./auth";

import { AuthPage } from "./pages/AuthPage";
import { DashboardPage } from "./pages/DashboardPage";
import { ChannelPage } from "./pages/ChannelPage";
import { AdminPage } from "./pages/AdminPage";
import { SearchPage } from "./pages/SearchPage";
import { ProfilePage } from "./pages/ProfilePage";
import { InvitationsPage } from "./pages/InvitationsPage";
import { NotFoundPage } from "./pages/NotFoundPage";

export default function App() {
  return (
    <Routes>
      <Route path="/auth" element={<AuthPage />} />

      <Route
        path="/"
        element={
          <RequireAuth>
            <RailLayout />
          </RequireAuth>
        }
      >
        <Route index element={<Navigate to="/dashboard" replace />} />
        <Route path="dashboard" element={<DashboardPage />} />
        <Route path="search" element={<SearchPage />} />
        <Route path="me" element={<ProfilePage />} />
        <Route path="invitations" element={<InvitationsPage />} />
        <Route path="w/:wsid" element={<WorkspaceLayout />}>
          <Route index element={<ChannelPage />} />
          <Route path="admin-settings" element={<AdminPage />} />
          <Route path=":cname" element={<ChannelPage />} />
        </Route>
      </Route>

      <Route path="*" element={<NotFoundPage />} />
    </Routes>
  );
}
