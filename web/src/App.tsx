import { BrowserRouter, Navigate, Route, Routes } from "react-router-dom";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { Toaster } from "sonner";
import { AppShell } from "@/components/AppShell";
import { ProjectsPage } from "@/pages/ProjectsPage";

const queryClient = new QueryClient();

export default function App() {
	return (
		<QueryClientProvider client={queryClient}>
			<BrowserRouter>
				<Routes>
					<Route element={<AppShell />}>
						<Route path="/projects" element={<ProjectsPage />} />
						<Route path="*" element={<Navigate to="/projects" replace />} />
					</Route>
				</Routes>
			</BrowserRouter>
			<Toaster theme="dark" richColors />
		</QueryClientProvider>
	);
}
