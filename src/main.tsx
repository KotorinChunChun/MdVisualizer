import React from "react";
import ReactDOM from "react-dom/client";
import { prepareDesktopStartup } from "./lib/desktopLaunch";
import { installNativeConfirmation } from "./lib/nativeDialogs";

installNativeConfirmation();

void Promise.all([prepareDesktopStartup(), import("./App")]).then(([initial, { default: App }]) => {
  ReactDOM.createRoot(document.getElementById("root") as HTMLElement).render(
    <React.StrictMode>
      <App startup={initial} />
    </React.StrictMode>,
  );
});
