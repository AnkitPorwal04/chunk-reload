document.querySelector("button").onclick = async () => {
  // The plugin-installed listener sees the real unhandled dynamic-import error.
  const { default: label } = await import("./lazy.js");
  document.querySelector("output").textContent = label;
};
document.body.dataset.ready = "true";
