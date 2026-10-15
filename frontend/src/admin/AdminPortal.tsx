import { useState } from "react";
import { useSearchParams } from "react-router-dom";
import { type ExecutiveRole } from "./data";
import { ExecutiveNav } from "./components/ExecutiveNav";
import { ExecutiveHeader } from "./components/ExecutiveHeader";
import { CeoView } from "./views/CeoView";
import { CooView } from "./views/CooView";
import { CfoView } from "./views/CfoView";
import { CmoView } from "./views/CmoView";
import { CisoView } from "./views/CisoView";
import { AdminView } from "./views/AdminView";

export default function AdminPortal() {
  const [searchParams, setSearchParams] = useSearchParams();
  const roleParam = searchParams.get("role") as ExecutiveRole | null;
  const initialRole: ExecutiveRole =
    roleParam && ["ceo", "coo", "cfo", "cmo", "ciso", "admin"].includes(roleParam)
      ? roleParam
      : "ceo";

  const [currentRole, setCurrentRole] = useState<ExecutiveRole>(initialRole);
  const [searchQuery, setSearchQuery] = useState("");
  const [isRefreshing, setIsRefreshing] = useState(false);

  const handleSelectRole = (role: ExecutiveRole) => {
    setCurrentRole(role);
    setSearchParams({ role });
  };

  const handleRefresh = () => {
    setIsRefreshing(true);
    setTimeout(() => setIsRefreshing(false), 800);
  };

  const renderActiveView = () => {
    switch (currentRole) {
      case "ceo":
        return <CeoView />;
      case "coo":
        return <CooView />;
      case "cfo":
        return <CfoView />;
      case "cmo":
        return <CmoView />;
      case "ciso":
        return <CisoView />;
      case "admin":
        return <AdminView />;
      default:
        return <CeoView />;
    }
  };

  return (
    <div className="flex min-h-screen bg-[#0A0713] font-sans text-white antialiased selection:bg-rose-500 selection:text-white">
      {/* Sidebar Navigation */}
      <ExecutiveNav
        currentRole={currentRole}
        onSelectRole={handleSelectRole}
      />

      {/* Main Content Area */}
      <div className="flex flex-1 flex-col overflow-y-auto">
        <ExecutiveHeader
          currentRole={currentRole}
          searchQuery={searchQuery}
          onSearchChange={setSearchQuery}
          onRefresh={handleRefresh}
          isRefreshing={isRefreshing}
        />

        <main className="flex-1 p-8">
          <div className="mx-auto max-w-7xl">{renderActiveView()}</div>
        </main>
      </div>
    </div>
  );
}
