import { useState } from "react";
import { Network } from "lucide-react";
import { ControlHint } from "@research-assistant/workbench-sdk/overlay";
import {
  Button,
  Sidebar,
  SidebarContent,
  SidebarGroup,
  SidebarGroupContent,
  SidebarHeader,
} from "@research-assistant/workbench-sdk/ui";
import { NalManagementPanel } from "./NalManagementPanel";
import { NalQueryDirectory } from "./NalQueryDirectory";
import { NalQueryControl } from "./NalQueryControl";
import type { NalAnnotationTarget } from "./NalStatements";
import type { NalController } from "./useNal";

export function NalSidebar({controller,onAnnotate}:{readonly controller:NalController;readonly onAnnotate:(target:NalAnnotationTarget)=>void}) {
  const [managing,setManaging]=useState(false);
  return <aside className="nal-sidebar-shell" aria-label="文献概念与关系">
    <Sidebar collapsible="none" className="nal-sidebar">
      <SidebarHeader className="nal-sidebar-heading"><header><strong>概念与关系</strong>
        <div className="nal-row-actions">
          <ControlHint content="管理概念与关系"><Button variant="ghost" size="icon-sm" type="button" aria-label="管理概念与关系" disabled={!controller.ready || controller.busy} onClick={()=>setManaging(true)}><Network size={14} strokeWidth={1.75} aria-hidden="true"/></Button></ControlHint>
          <NalQueryControl controller={controller}/>
        </div>
      </header></SidebarHeader>
      <SidebarContent>
        <SidebarGroup className="nal-sidebar-group">
          <SidebarGroupContent>
            <NalQueryDirectory controller={controller}/>
            {!controller.ready && (controller.loading
              ? <p className="nal-sidebar-status" role="status">正在载入关系…</p>
              : <p className="nal-sidebar-status is-alert" role="alert"><span>关系尚未载入，请刷新重试。</span><Button variant="outline" size="xs" type="button" onClick={()=>void controller.refresh()}>重试</Button></p>)}
          </SidebarGroupContent>
        </SidebarGroup>
      </SidebarContent>
    </Sidebar>
    {managing && <NalManagementPanel controller={controller} onClose={()=>setManaging(false)} onAnnotate={onAnnotate}/>}
  </aside>;
}
