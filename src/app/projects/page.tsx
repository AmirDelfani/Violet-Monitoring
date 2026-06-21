"use client";

import { ProjectsPanel } from "@/components/ProjectsPanel";

export default function ProjectsPage() {
  return (
    <div className="grid grid-cols-1 gap-4">
      <ProjectsPanel delay={0.04} />
    </div>
  );
}
