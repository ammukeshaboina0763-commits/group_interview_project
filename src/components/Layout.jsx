import React from 'react';
import { NavLink, Outlet } from 'react-router-dom';
import { BarChart3, Columns3, ShieldCheck, Users } from 'lucide-react';
import { useAuth } from '../context/AuthContext.jsx';
import { formatRoleLabel } from '../lib/format.js';

export default function Layout() {
  const { users, currentUser, selectPersona } = useAuth();

  return (
    <div className="app-shell">
      <header className="topbar">
        <div className="topbar-left">
          <NavLink to="/candidates" className="brand">
            <span className="brand-mark">
              <ShieldCheck size={18} />
            </span>
            <span>TalentPulse</span>
          </NavLink>

          <nav className="nav-links" aria-label="Primary">
            <NavLink
              to="/candidates"
              className={({ isActive }) => `nav-link ${isActive ? 'active' : ''}`}
            >
              <Columns3 size={16} />
              <span>Pipeline Board</span>
            </NavLink>
            <NavLink
              to="/analytics/hiring"
              className={({ isActive }) => `nav-link ${isActive ? 'active' : ''}`}
            >
              <BarChart3 size={16} />
              <span>Hiring Analytics</span>
            </NavLink>
          </nav>
        </div>

        <div className="persona-switcher">
          {currentUser && (
            <div className="persona-pill" title="Switch persona to test RBAC & Blind Evaluation Mode">
              <Users size={15} color="#475569" />
              <select
                aria-label="Active Persona"
                className="persona-select"
                value={currentUser.id}
                onChange={(e) => selectPersona(e.target.value)}
              >
                {users.map((u) => (
                  <option key={u.id} value={u.id}>
                    {u.name} ({formatRoleLabel(u.role)})
                  </option>
                ))}
              </select>
              <span className="persona-role-tag">{formatRoleLabel(currentUser.role)}</span>
            </div>
          )}
        </div>
      </header>

      <main className="main-content">
        <Outlet />
      </main>
    </div>
  );
}
