import { Navigate, Route, Routes, useLocation } from "react-router-dom";
import { useAuth } from "./auth/AuthContext.jsx";
import Layout from "./components/Layout.jsx";
import Login from "./pages/Login.jsx";
import Dashboard from "./pages/Dashboard.jsx";
import Timetable from "./pages/Timetable.jsx";
import Grades from "./pages/Grades.jsx";
import Homework from "./pages/Homework.jsx";
import Activity from "./pages/Activity.jsx";
import Absences from "./pages/Absences.jsx";
import Calendar from "./pages/Calendar.jsx";
import Messages from "./pages/Messages.jsx";
import Buses from "./pages/Buses.jsx";
import BusStop from "./pages/BusStop.jsx";
import More from "./pages/More.jsx";

function RequireAuth({ children }) {
  const { isAuthed } = useAuth();
  const loc = useLocation();
  if (!isAuthed) return <Navigate to={`/login?next=${encodeURIComponent(loc.pathname + loc.search)}`} replace />;
  return children;
}

const guarded = (el) => <RequireAuth>{el}</RequireAuth>;

export default function App() {
  const { isAuthed } = useAuth();
  return (
    <Routes>
      <Route element={<Layout />}>
        <Route path="login" element={<Login />} />
        <Route index element={guarded(<Dashboard />)} />
        <Route path="timetable" element={guarded(<Timetable />)} />
        <Route path="grades" element={guarded(<Grades />)} />
        <Route path="homework" element={guarded(<Homework />)} />
        <Route path="activity" element={guarded(<Activity />)} />
        <Route path="absences" element={guarded(<Absences />)} />
        <Route path="calendar" element={guarded(<Calendar />)} />
        <Route path="messages" element={guarded(<Messages />)} />
        <Route path="more" element={guarded(<More />)} />
        <Route path="buses" element={<Buses />} />
        <Route path="buses/:id" element={<BusStop />} />
        <Route path="*" element={<Navigate to={isAuthed ? "/" : "/buses"} replace />} />
      </Route>
    </Routes>
  );
}
