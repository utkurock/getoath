import { useState } from "react";

type Theme = "system" | "light" | "dark";
const KEY = "oath-theme";

function stored(): Theme {
  const value = localStorage.getItem(KEY);
  return value === "light" || value === "dark" ? value : "system";
}

/** System, light or dark; the choice lives on <html data-theme> and in localStorage. */
export function ThemeSwitch() {
  const [theme, setTheme] = useState<Theme>(stored);

  function choose(next: Theme) {
    setTheme(next);
    if (next === "system") {
      localStorage.removeItem(KEY);
      delete document.documentElement.dataset.theme;
    } else {
      localStorage.setItem(KEY, next);
      document.documentElement.dataset.theme = next;
    }
  }

  return (
    <div className="theme-switch" role="group" aria-label="Appearance">
      {(["system", "light", "dark"] as const).map((t) => (
        <button key={t} type="button" aria-pressed={theme === t} onClick={() => choose(t)}>
          {t}
        </button>
      ))}
    </div>
  );
}
