import { NavLink, useLocation } from "react-router"
import { Home, Link, ListTodo, FolderKanban, ClipboardList, NotebookPen } from "lucide-react"

import logoLight from "#assets/logo-light.svg"
import logoDark from "#assets/logo-dark.svg"
import { NavUser } from "#components/nav-user"
import {
  Sidebar,
  SidebarContent,
  SidebarFooter,
  SidebarGroup,
  SidebarGroupContent,
  SidebarHeader,
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
  SidebarRail,
} from "#components/ui/sidebar"

const items = [
  { title: "Dashboard",        to: "/dashboard", icon: Home          },
  { title: "Todo",             to: "/todo",      icon: ListTodo      },
  { title: "Save Links",      to: "/links",     icon: Link          },
  { title: "Project Planner", to: "/projects",  icon: FolderKanban  },
  { title: "Work Log",        to: "/work-log",  icon: ClipboardList },
  { title: "Notes",           to: "/notes",     icon: NotebookPen   },
]

export function AppSidebar() {
  const { pathname } = useLocation()

  return (
    <Sidebar collapsible="icon">
      <SidebarHeader>
        <SidebarMenu>
          <SidebarMenuItem>
            <SidebarMenuButton size="lg" asChild tooltip="Personal OS">
              <NavLink to="/dashboard">
                <div className="border-border bg-sidebar-accent flex aspect-square size-8 shrink-0 items-center justify-center rounded-lg border">
                  <img src={logoLight} alt="Personal OS" className="size-5 dark:hidden" />
                  <img src={logoDark} alt="Personal OS" className="hidden size-5 dark:block" />
                </div>
                <div className="flex flex-col gap-0.5 leading-none">
                  <span className="font-semibold">Personal OS</span>
                  <span className="text-xs text-muted-foreground">v1.5.0</span>
                </div>
              </NavLink>
            </SidebarMenuButton>
          </SidebarMenuItem>
        </SidebarMenu>
      </SidebarHeader>
      <SidebarContent>
        <SidebarGroup>
          <SidebarGroupContent>
            <SidebarMenu>
              {items.map((item) => (
                <SidebarMenuItem key={item.title}>
                  <SidebarMenuButton
                    asChild
                    isActive={pathname === item.to}
                    tooltip={item.title}
                  >
                    <NavLink to={item.to}>
                      <item.icon />
                      <span>{item.title}</span>
                    </NavLink>
                  </SidebarMenuButton>
                </SidebarMenuItem>
              ))}
            </SidebarMenu>
          </SidebarGroupContent>
        </SidebarGroup>
      </SidebarContent>
      <SidebarFooter>
        <NavUser />
      </SidebarFooter>
      <SidebarRail />
    </Sidebar>
  )
}
