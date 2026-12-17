import { Project } from "@qagent/shared";
import { db } from "./db";

export async function loadProject(projectId: string): Promise<Project> {
  const { data, error } = await db.from("projects").select("*").eq("id", projectId).single();
  if (error || !data) throw new Error(`Project ${projectId} not found: ${error?.message ?? "no row"}`);
  return Project.parse(data);
}

export async function setProjectStatus(projectId: string, status: string) {
  const { error } = await db.from("projects").update({ status }).eq("id", projectId);
  if (error) throw new Error(`Could not update project status: ${error.message}`);
}
