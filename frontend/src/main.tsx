import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { App } from "./App";
import "./styles.css";

// Fail clearly if the HTML entry point and React mount point drift apart.
const root = document.getElementById("root");
if (!root) throw new Error("Missing application root element");
createRoot(root).render(<StrictMode><App /></StrictMode>);
