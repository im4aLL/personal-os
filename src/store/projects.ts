import { create } from "zustand"
import {
  getProjects, createProject, reorderProjects,
  getPhasesForProject, createPhase, deletePhase, reorderPhases,
  getWorkItemsForProject, createWorkItem, deleteWorkItem, reorderWorkItems,
  getProjectProgress,
  type ProjectProgress,
} from "#lib/projects"
import type { ProjectProgressStat } from "#lib/project-progress"
import type {
  Project, ProjectPhase, WorkItemWithPhase,
  CreateProjectInput,
  CreatePhaseInput,
  CreateWorkItemInput,
} from "#lib/types/project"

function toProgressMap(rows: ProjectProgress[]): Record<string, ProjectProgressStat> {
  return Object.fromEntries(rows.map(r => [r.project_id, { total: r.total, done: r.done }]))
}

/** Computes total and completed non-separator work item counts for a project. */
function computeWorkItemProgress(items: WorkItemWithPhase[]): ProjectProgressStat {
  let total = 0
  let done = 0

  for (const item of items) {
    if (item.is_separator) {
      continue
    }
    total += 1
    if (item.status === "done") {
      done += 1
    }
  }

  return { total, done }
}

let selectProjectGen = 0

interface ProjectsStore {
  projects:    Project[]
  selectedId:  string | null
  phases:      ProjectPhase[]
  workItems:   WorkItemWithPhase[]
  loading:     boolean
  progress:    Record<string, ProjectProgressStat>

  loadProjects:       () => Promise<void>
  refreshProjects:    () => Promise<void>
  selectProject:      (id: string) => Promise<void>

  addProject:         (input: CreateProjectInput) => Promise<Project>
  patchProject:       (id: string, patch: Partial<Project>) => void
  removeProject:      (id: string) => void
  reorderProjects:    (orderedIds: string[]) => Promise<void>

  addPhase:           (input: CreatePhaseInput) => Promise<void>
  patchPhase:         (id: string, patch: Partial<ProjectPhase>) => void
  removePhase:        (id: string) => Promise<void>
  movePhase:          (id: string, dir: "up" | "down") => Promise<void>

  addWorkItem:        (input: CreateWorkItemInput) => Promise<void>
  patchWorkItem:      (id: string, patch: Partial<WorkItemWithPhase>) => void
  removeWorkItem:     (id: string) => Promise<void>
  addSeparator:       () => Promise<void>
  reorderWorkItems:   (orderedIds: string[]) => Promise<void>
  reset:              () => void
}

export const useProjectsStore = create<ProjectsStore>((set, get) => ({
  projects:   [],
  selectedId: null,
  phases:     [],
  workItems:  [],
  loading:    true,
  progress:   {},

  loadProjects: async () => {
    set({ loading: true })
    try {
      const [projects, progress] = await Promise.all([
        getProjects(),
        getProjectProgress().catch(err => {
          console.warn("Failed to load project progress:", err)
          return [] as ProjectProgress[]
        }),
      ])
      set({ projects, progress: toProgressMap(progress), loading: false })
    } catch (err) {
      console.error("Failed to load projects:", err)
      set({ loading: false })
    }
  },

  refreshProjects: async () => {
    try {
      const [projects, progress] = await Promise.all([
        getProjects(),
        getProjectProgress().catch(err => {
          console.warn("Failed to load project progress:", err)
          return [] as ProjectProgress[]
        }),
      ])
      set({ projects, progress: toProgressMap(progress) })
      const { selectedId } = get()
      if (selectedId) {
        const gen = selectProjectGen
        const [phases, workItems] = await Promise.all([
          getPhasesForProject(selectedId),
          getWorkItemsForProject(selectedId),
        ])
        if (gen === selectProjectGen && get().selectedId === selectedId) {
          set({ phases, workItems })
        }
      }
    } catch (err) {
      console.error("Failed to refresh projects:", err)
    }
  },

  selectProject: async (id) => {
    const gen = ++selectProjectGen
    set({ selectedId: id, phases: [], workItems: [] })
    try {
      const [phases, workItems] = await Promise.all([
        getPhasesForProject(id),
        getWorkItemsForProject(id),
      ])
      if (gen !== selectProjectGen) {
        return
      }
      set({ phases, workItems })
    } catch (err) {
      console.error("Failed to load project data:", err)
    }
  },

  addProject: async (input) => {
    const project = await createProject(input)
    set(s => ({ projects: [...s.projects, project] }))
    return project
  },

  patchProject: (id, patch) =>
    set(s => ({
      projects: s.projects.map(p => p.id === id ? { ...p, ...patch } : p),
      workItems:
        patch.week_count !== undefined && s.selectedId === id
          ? s.workItems.map(w => ({
              ...w,
              start_week: Math.min(w.start_week, patch.week_count!),
              end_week:   Math.min(w.end_week, patch.week_count!),
            }))
          : s.workItems,
    })),

  removeProject: (id) => {
    if (get().selectedId === id) {
      selectProjectGen += 1
    }
    set(s => {
      const { [id]: _removed, ...restProgress } = s.progress
      return {
        projects:   s.projects.filter(p => p.id !== id),
        selectedId: s.selectedId === id ? null : s.selectedId,
        phases:     s.selectedId === id ? [] : s.phases,
        workItems:  s.selectedId === id ? [] : s.workItems,
        progress:   restProgress,
      }
    })
  },

  reorderProjects: async (orderedIds) => {
    const previous = get().projects
    const byId = new Map(previous.map(p => [p.id, p]))
    const reordered = orderedIds
      .map((id, i) => {
        const p = byId.get(id)
        return p ? { ...p, position: i } : null
      })
      .filter((p): p is Project => p !== null)
    set({ projects: reordered })

    try {
      await reorderProjects(orderedIds)
    } catch (err) {
      console.error("Failed to reorder projects:", err)
      set({ projects: previous })
    }
  },

  addPhase: async (input) => {
    const { selectedId, phases } = get()
    if (!selectedId) return
    const nextPosition = phases.reduce((max, p) => Math.max(max, p.position), -1) + 1
    const phase = await createPhase(selectedId, input, nextPosition)
    set(s => ({ phases: [...s.phases, phase] }))
  },

  patchPhase: (id, patch) =>
    set(s => ({
      phases: s.phases.map(p => p.id === id ? { ...p, ...patch } : p),
      workItems: s.workItems.map(w =>
        w.phase_id === id && w.phase ? { ...w, phase: { ...w.phase, ...patch } } : w
      ),
    })),

  removePhase: async (id) => {
    await deletePhase(id)
    set(s => ({
      phases:    s.phases.filter(p => p.id !== id),
      workItems: s.workItems.map(w => w.phase_id === id ? { ...w, phase_id: null, phase: null } : w),
    }))
  },

  movePhase: async (id, dir) => {
    const previous = get().phases
    const idx = previous.findIndex(p => p.id === id)
    if (idx === -1) return
    const newIdx = dir === "up" ? idx - 1 : idx + 1
    if (newIdx < 0 || newIdx >= previous.length) return

    const reordered = [...previous]
    ;[reordered[idx], reordered[newIdx]] = [reordered[newIdx], reordered[idx]]
    const updated = reordered.map((p, i) => ({ ...p, position: i }))
    set({ phases: updated })

    try {
      await reorderPhases(updated.map(p => p.id))
    } catch (err) {
      console.error("Failed to reorder phases:", err)
      set({ phases: previous })
    }
  },

  addWorkItem: async (input) => {
    const { selectedId } = get()
    if (!selectedId) return
    const item = await createWorkItem(selectedId, input)
    set(s => {
      const workItems = [...s.workItems, item]
      return {
        workItems,
        progress: {
          ...s.progress,
          [selectedId]: computeWorkItemProgress(workItems),
        },
      }
    })
  },

  patchWorkItem: (id, patch) =>
    set(s => {
      const workItems = s.workItems.map(w => w.id === id ? { ...w, ...patch } : w)
      return {
        workItems,
        progress: s.selectedId
          ? { ...s.progress, [s.selectedId]: computeWorkItemProgress(workItems) }
          : s.progress,
      }
    }),

  removeWorkItem: async (id) => {
    await deleteWorkItem(id)
    set(s => {
      const workItems = s.workItems.filter(w => w.id !== id)
      return {
        workItems,
        progress: s.selectedId
          ? { ...s.progress, [s.selectedId]: computeWorkItemProgress(workItems) }
          : s.progress,
      }
    })
  },

  addSeparator: async () => {
    const { selectedId, workItems } = get()
    if (!selectedId) return
    const nextPosition = workItems.reduce((max, w) => Math.max(max, w.position), -1) + 1
    const item = await createWorkItem(selectedId, {
      phase_id:     null,
      title:        "",
      person:       null,
      comment:      null,
      jira_ticket:  null,
      status:       "pending",
      start_week:   1,
      end_week:     1,
      position:     nextPosition,
      is_separator: true,
    })
    set(s => ({ workItems: [...s.workItems, item] }))
  },

  reorderWorkItems: async (orderedIds) => {
    const { selectedId, workItems: previous } = get()
    if (!selectedId) return
    const byId = new Map(previous.map(w => [w.id, w]))
    const reordered = orderedIds
      .map((id, i) => {
        const w = byId.get(id)
        return w ? { ...w, position: i } : null
      })
      .filter((w): w is WorkItemWithPhase => w !== null)
    set({ workItems: reordered })

    try {
      await reorderWorkItems(selectedId, orderedIds)
    } catch (err) {
      console.error("Failed to reorder work items:", err)
      set({ workItems: previous })
    }
  },

  reset: () => {
    selectProjectGen += 1
    set({
      projects:   [],
      selectedId: null,
      phases:     [],
      workItems:  [],
      loading:    true,
      progress:   {},
    })
  },
}))
