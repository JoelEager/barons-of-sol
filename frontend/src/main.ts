import "@fontsource/orbitron/700.css";
import "@fontsource/exo-2/400.css";
import "@fontsource/exo-2/600.css";
import "./theme.css";
import { mount } from "svelte";
import App from "./App.svelte";

const app = mount(App, { target: document.getElementById("app")! });

export default app;
