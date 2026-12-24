import { useEffect, useMemo, useState } from "react";
import legacyHtml from "../legacy.html?raw";

function getLegacyMarkup() {
  const parsed = new DOMParser().parseFromString(legacyHtml, "text/html");
  const body = parsed.body;

  body.querySelectorAll("script").forEach(script => script.remove());
  return body.innerHTML;
}

export default function App() {
  const markup = useMemo(getLegacyMarkup, []);
  const [loadError, setLoadError] = useState("");

  useEffect(() => {
    let active = true;

    import("../app.js")
      .then(() => {
        if (!active) return;
      })
      .catch(error => {
        if (!active) return;
        console.error("Unable to initialize the Himaya application.", error);
        setLoadError("The application could not be initialized. Reload the page to try again.");
      });

    return () => {
      active = false;
    };
  }, []);

  if (loadError) {
    return (
      <main className="app-load-error" role="alert">
        <h1>Himaya is temporarily unavailable</h1>
        <p>{loadError}</p>
        <button type="button" onClick={() => window.location.reload()}>
          Reload
        </button>
      </main>
    );
  }

  return <div dangerouslySetInnerHTML={{ __html: markup }} />;
}
