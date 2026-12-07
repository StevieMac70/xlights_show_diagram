"use strict";

const byId = (id) => document.getElementById(id);
const networkInput = byId("networks-file");
const modelsInput = byId("models-file");
const reportLogoInput = byId("report-logo-file");
const buildButton = byId("build-map");
const errorMessage = byId("error-message");
const mapPanel = byId("map-panel");
const uploadPanel = byId("upload-panel");
const controllerMap = byId("controller-map");
const diagramViewport = byId("diagram-viewport");
const STORAGE_KEY = "xlights-controller-power-map:v1";
const WIRE_COLORS = ["#ff873c", "#24c9e8", "#80e244", "#ffcb35", "#ae7bff", "#ff5861", "#22d6a4", "#fd9c42"];

let currentMap = null;
let controllerSettings = loadPowerSettings();

networkInput.addEventListener("change", () => updateFileName(networkInput, "networks-name"));
modelsInput.addEventListener("change", () => updateFileName(modelsInput, "models-name"));
buildButton.addEventListener("click", buildMap);
byId("reload-files").addEventListener("click", () => {
  networkInput.value = "";
  modelsInput.value = "";
  byId("networks-name").textContent = "Choose XML file";
  byId("models-name").textContent = "Choose XML file";
  buildButton.disabled = true;
  currentMap = null;
  controllerMap.replaceChildren();
  mapPanel.hidden = true;
  uploadPanel.hidden = false;
  errorMessage.hidden = true;
  window.scrollTo({ top: 0, behavior: "smooth" });
});
byId("export-csv").addEventListener("click", exportCsv);
byId("print-map").addEventListener("click", () => window.print());
reportLogoInput.addEventListener("change", handleReportLogo);
byId("clear-report-logo").addEventListener("click", clearReportLogo);
byId("map-search").addEventListener("input", renderMap);
byId("fit-diagram").addEventListener("click", () => {
  diagramViewport.scrollTo({ left: 0, top: 0, behavior: "smooth" });
});

function updateFileName(input, targetId) {
  const file = input.files[0];
  byId(targetId).textContent = file ? file.name : "Choose XML file";
  buildButton.disabled = !(networkInput.files[0] && modelsInput.files[0]);
  errorMessage.hidden = true;
}

function handleReportLogo() {
  const file = reportLogoInput.files[0];
  if (!file) return;
  const status = byId("report-logo-status");
  if (!["image/png", "image/jpeg", "image/webp"].includes(file.type)) {
    status.textContent = "Choose a PNG, JPEG, or WebP image.";
    reportLogoInput.value = "";
    return;
  }
  if (file.size > 5 * 1024 * 1024) {
    status.textContent = "Logo must be 5 MB or smaller.";
    reportLogoInput.value = "";
    return;
  }
  const reader = new FileReader();
  reader.addEventListener("load", () => {
    if (typeof reader.result !== "string") {
      status.textContent = "Could not read this logo file.";
      return;
    }
    const image = byId("report-logo");
    image.src = reader.result;
    image.alt = `Report logo: ${file.name}`;
    image.addEventListener("error", () => {
      clearReportLogo();
      status.textContent = "This image could not be displayed.";
    }, { once: true });
    byId("report-branding").hidden = false;
    byId("clear-report-logo").hidden = false;
    byId("logo-picker-label").textContent = "Change logo";
    status.textContent = `${file.name} will appear on printed reports.`;
    reportLogoInput.value = "";
  });
  reader.addEventListener("error", () => {
    status.textContent = "Could not read this logo file.";
  }, { once: true });
  reader.readAsDataURL(file);
}

function clearReportLogo() {
  const image = byId("report-logo");
  image.removeAttribute("src");
  image.alt = "Report logo";
  byId("report-branding").hidden = true;
  byId("clear-report-logo").hidden = true;
  byId("logo-picker-label").textContent = "Add report logo";
  byId("report-logo-status").textContent = "";
  reportLogoInput.value = "";
}

function loadPowerSettings() {
  try {
    const saved = window.localStorage.getItem(STORAGE_KEY);
    return saved ? JSON.parse(saved) : {};
  } catch (error) {
    console.warn("Could not read saved power settings.", error);
    return {};
  }
}

function persistPowerSettings() {
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(controllerSettings));
  } catch (error) {
    console.warn("Could not save power settings in this browser.", error);
  }
}

async function buildMap() {
  errorMessage.hidden = true;
  buildButton.disabled = true;
  buildButton.textContent = "Reading XML…";
  try {
    const [networkText, modelsText] = await Promise.all([
      networkInput.files[0].text(),
      modelsInput.files[0].text()
    ]);
    const networkDoc = parseXml(networkText, networkInput.files[0].name);
    const modelsDoc = parseXml(modelsText, modelsInput.files[0].name);
    resetControllerSettings();
    currentMap = combineData(networkDoc, modelsDoc);
    if (!currentMap.controllers.length) {
      throw new Error("No controllers were found in the network XML.");
    }
    byId("source-summary").textContent =
      `${currentMap.controllers.length} controllers · ${currentMap.modelCount} assigned props · ${currentMap.portsCount} active ports`;
    mapPanel.hidden = false;
    uploadPanel.hidden = true;
    byId("map-search").value = "";
    renderMap();
  } catch (error) {
    errorMessage.textContent = error instanceof Error ? error.message : "Unable to read these XML files.";
    errorMessage.hidden = false;
  } finally {
    buildButton.disabled = !(networkInput.files[0] && modelsInput.files[0]);
    buildButton.innerHTML = 'Build power map <span aria-hidden="true">→</span>';
  }
}

function resetControllerSettings() {
  controllerSettings = {};
  try {
    window.localStorage.removeItem(STORAGE_KEY);
  } catch (error) {
    console.warn("Could not clear saved controller settings from this browser.", error);
  }
}

function parseXml(text, fileName) {
  const document = new DOMParser().parseFromString(text, "application/xml");
  if (document.querySelector("parsererror")) {
    throw new Error(`${fileName} is not valid XML. Check the file and try again.`);
  }
  return document;
}

function combineData(networkDoc, modelsDoc) {
  const controllers = new Map();
  for (const element of networkDoc.querySelectorAll("Networks > Controller")) {
    const name = element.getAttribute("Name");
    if (!name) continue;
    const controller = {
      id: element.getAttribute("xlId") || element.getAttribute("Id") || name,
      name,
      vendor: element.getAttribute("Vendor") || "",
      model: element.getAttribute("Model") || "",
      variant: element.getAttribute("Variant") || "",
      ip: element.getAttribute("IP") || "",
      type: element.getAttribute("Type") || "",
      protocol: element.getAttribute("Protocol") || "",
      props: []
    };
    controllers.set(name, controller);
  }

  const modelElements = [...modelsDoc.querySelectorAll("models > model")];
  for (const element of modelElements) {
    const controllerName = element.getAttribute("Controller");
    if (!controllerName) continue;
    if (!controllers.has(controllerName)) {
      controllers.set(controllerName, {
        id: `unregistered:${controllerName}`,
        name: controllerName,
        vendor: "",
        model: "",
        variant: "",
        ip: "",
        type: "",
        protocol: "",
        props: []
      });
    }
    const connection = element.querySelector(":scope > ControllerConnection");
    const pixels = getPixelCount(element);
    controllers.get(controllerName).props.push({
      name: element.getAttribute("name") || "Unnamed prop",
      type: element.getAttribute("DisplayAs") || "Model",
      port: connection ? connection.getAttribute("Port") || "Unspecified" : "Unspecified",
      protocol: connection ? connection.getAttribute("Protocol") || "" : "",
      pixels: pixels.count,
      countSource: pixels.source,
      xlId: element.getAttribute("xlId") || "",
      chainParent: element.getAttribute("ModelChain")?.trim().replace(/^>/, "").trim() || null,
      chainChildren: []
    });
  }

  const result = [...controllers.values()].map((controller) => {
    linkPropChains(controller.props);
    const ports = new Map();
    for (const prop of controller.props) {
      if (!ports.has(prop.port)) ports.set(prop.port, []);
      ports.get(prop.port).push(prop);
    }
    return {
      ...controller,
      pixels: controller.props.reduce((sum, prop) => sum + (prop.pixels || 0), 0),
      unknownPixelProps: controller.props.filter((prop) => prop.pixels === null).length,
      ports: [...ports.entries()]
        .map(([port, props]) => ({
          port,
          props: props.sort((a, b) => a.name.localeCompare(b.name)),
          pixels: props.reduce((sum, prop) => sum + (prop.pixels || 0), 0)
        }))
        .sort((a, b) => {
          if (a.port === "Unspecified") return 1;
          if (b.port === "Unspecified") return -1;
          return Number(a.port) - Number(b.port) || a.port.localeCompare(b.port);
        })
    };
  });
  const assignedProps = result.flatMap((controller) => controller.props);
  return {
    controllers: result.sort((a, b) => a.name.localeCompare(b.name)),
    modelCount: assignedProps.length,
    portsCount: result.reduce((sum, controller) => sum + controller.ports.length, 0),
    pixelCount: assignedProps.reduce((sum, prop) => sum + (prop.pixels || 0), 0),
    unknownPixelProps: assignedProps.filter((prop) => prop.pixels === null).length
  };
}

function linkPropChains(props) {
  const propsByName = new Map();
  for (const prop of props) {
    if (!propsByName.has(prop.name)) propsByName.set(prop.name, []);
    propsByName.get(prop.name).push(prop);
  }
  for (const prop of props) {
    prop.chainChildren = [];
    const matches = prop.chainParent ? propsByName.get(prop.chainParent) : null;
    prop.chainParent = matches?.length === 1 && matches[0] !== prop ? matches[0] : null;
  }
  for (const prop of props) {
    if (prop.chainParent) prop.chainParent.chainChildren.push(prop);
  }

  const state = new Map();
  function breakCycles(prop) {
    state.set(prop, 1);
    if (prop.chainParent) {
      if (state.get(prop.chainParent) === 1) {
        prop.chainParent.chainChildren = prop.chainParent.chainChildren.filter((child) => child !== prop);
        prop.chainParent = null;
      } else if (!state.has(prop.chainParent)) {
        breakCycles(prop.chainParent);
      }
    }
    state.set(prop, 2);
  }
  for (const prop of props) {
    if (!state.has(prop)) breakCycles(prop);
  }
}

function getPixelCount(element) {
  const explicit = element.getAttribute("PixelCount");
  if (explicit !== null && Number.isFinite(Number(explicit)) && Number(explicit) > 0) {
    return { count: Number(explicit), source: "xLights PixelCount" };
  }
  const displayAs = element.getAttribute("DisplayAs") || "";
  const nodeCount = numberAttribute(element, "NodesPerString");
  const strings = numberAttribute(element, "NumStrings", 1);
  const lightsPerNode = numberAttribute(element, "LightsPerNode", 1);

  if (displayAs === "Custom") {
    const encoded = element.getAttribute("CustomModelCompressed") || "";
    const derived = encoded.split(";").filter(Boolean).length;
    return derived > 0
      ? { count: derived, source: "derived from custom node layout" }
      : { count: null, source: "pixel count unavailable" };
  }
  if (displayAs === "Arches") {
    const arches = numberAttribute(element, "NumArches");
    const perArch = numberAttribute(element, "NodesPerArch");
    return validCount(perArch * arches * lightsPerNode, "xLights arch dimensions");
  }
  if (displayAs === "Candy Canes") {
    return validCount(
      numberAttribute(element, "NodesPerCane") *
        numberAttribute(element, "NumCanes", 1) *
        lightsPerNode,
      "xLights candy-cane dimensions"
    );
  }
  if (displayAs === "Cube") {
    const dimensions =
      numberAttribute(element, "CubeWidth") *
      numberAttribute(element, "CubeHeight") *
      numberAttribute(element, "CubeDepth");
    return validCount(dimensions * lightsPerNode, "xLights cube dimensions");
  }
  if (displayAs === "DmxMovingHeadAdv") {
    return { count: 0, source: "non-pixel DMX fixture" };
  }
  if (nodeCount > 0) {
    return validCount(nodeCount * strings * lightsPerNode, "xLights node dimensions");
  }
  return { count: null, source: "pixel count unavailable" };
}

function numberAttribute(element, name, fallback = 0) {
  const raw = element.getAttribute(name);
  if (raw === null || raw.trim() === "") return fallback;
  const value = Number(raw);
  return Number.isFinite(value) && value >= 0 ? value : fallback;
}

function validCount(value, source) {
  return Number.isFinite(value) && value > 0
    ? { count: value, source }
    : { count: null, source: "pixel count unavailable" };
}

function renderMap() {
  if (!currentMap) return;
  const query = byId("map-search").value.trim().toLocaleLowerCase();
  const visibleControllers = currentMap.controllers
    .map((controller) => filterController(controller, query))
    .filter(Boolean);
  renderDiagram(visibleControllers);
  byId("empty-search").hidden = visibleControllers.length > 0;
  const visibleModels = visibleControllers.reduce((sum, controller) => sum + controller.props.length, 0);
  const visiblePixels = visibleControllers.reduce(
    (sum, controller) => sum + controller.props.reduce((total, prop) => total + (prop.pixels || 0), 0),
    0
  );
  const visiblePorts = visibleControllers.reduce((sum, controller) => sum + controller.ports.length, 0);
  const configuredSupplies = visibleControllers.reduce(
    (sum, controller) => sum + getSettings(controller).types.length,
    0
  );
  const capacity = visibleControllers.reduce(
    (sum, controller) => sum + getSettings(controller).types.reduce((value, type) => value + (Number(type) || 0), 0),
    0
  );
  renderStats([
    ["Controllers", visibleControllers.length, "from network XML"],
    ["Props", visibleModels, "assigned in layout"],
    ["Pixels", visiblePixels.toLocaleString(), "counted across assigned props"],
    ["Power capacity", `${capacity.toLocaleString()} W`, `${configuredSupplies} supplies configured`]
  ]);
  byId("pixel-warning").hidden = currentMap.unknownPixelProps === 0;
  byId("pixel-warning").textContent = currentMap.unknownPixelProps
    ? `${currentMap.unknownPixelProps} prop(s) have no usable pixel count in the XML. Review those model definitions in xLights.`
    : "";
  byId("source-summary").dataset.visible = `${visiblePorts} visible ports`;
}

function filterController(controller, query) {
  if (!query) return { ...controller, props: controller.props, ports: controller.ports };
  const identity = [
    controller.name, controller.vendor, controller.model, controller.variant,
    controller.protocol, controller.ip, getSettings(controller).softwareVersion
  ]
    .join(" ").toLocaleLowerCase();
  if (identity.includes(query)) return { ...controller, props: controller.props, ports: controller.ports };
  const props = controller.props.filter((prop) =>
    [prop.name, prop.type, prop.port, prop.protocol].join(" ").toLocaleLowerCase().includes(query)
  );
  if (!props.length) return null;
  const ports = controller.ports
    .map((port) => ({ ...port, props: port.props.filter((prop) => props.includes(prop)) }))
    .filter((port) => port.props.length);
  return { ...controller, props, ports };
}

function getSettings(controller) {
  const saved = controllerSettings[controller.id] || {};
  const count = Number.isInteger(Number(saved.count)) && Number(saved.count) >= 0
    ? Math.min(Number(saved.count), 24)
    : 0;
  const types = Array.from({ length: count }, (_, index) => {
    const value = saved.types && saved.types[index];
    return value === "350" || value === "600" ? value : "";
  });
  const voltages = Array.from({ length: count }, (_, index) => {
    const value = saved.voltages && saved.voltages[index];
    return value === "5" || value === "12" ? value : "";
  });
  return {
    count,
    types,
    voltages,
    softwareVersion: typeof saved.softwareVersion === "string" ? saved.softwareVersion : ""
  };
}

function getVersionLabel(controller) {
  const fppController =
    controller.vendor.toLocaleLowerCase().includes("kulp") ||
    controller.vendor.toLocaleLowerCase() === "fpp" ||
    controller.name.toLocaleLowerCase().startsWith("fpp-");
  return fppController ? "FPP version" : "Firmware version";
}

function renderDiagram(controllers) {
  controllerMap.replaceChildren();
  const controllerX = 36;
  const controllerWidth = 350;
  const propX = 500;
  const propWidth = 280;
  const chainColumnStep = 320;
  const propStep = 66;
  const topPadding = 24;
  const laneGap = 40;
  let laneTop = topPadding;
  const lanes = [];
  let maxChainDepth = 0;

  for (const controller of controllers) {
    const lane = createElement("section", "diagram-lane");
    const orderedProps = orderPropsForDiagram(controller.props);
    const visibleProps = new Set(orderedProps);
    const depths = new Map(orderedProps.map((prop) => [prop, getChainDepth(prop, visibleProps)]));
    maxChainDepth = Math.max(maxChainDepth, ...depths.values(), 0);
    const propsHeight = Math.max(100, orderedProps.length * propStep);
    const controllerHeight = controller.ports.length
      ? 212 + controller.ports.length * 28
      : 280;
    const laneHeight = Math.max(propsHeight, controllerHeight) + laneGap;
    lane.style.height = `${laneHeight}px`;
    lane.style.top = `${laneTop}px`;

    const card = createControllerNode(controller);
    card.style.left = `${controllerX}px`;
    card.style.top = "0";
    card.style.width = `${controllerWidth}px`;
    lane.append(card);

    const propNodes = [];
    orderedProps.forEach((prop, index) => {
      const visibleChildren = prop.chainChildren.filter((child) => visibleProps.has(child));
      const propNode = createPropNode(prop, visibleChildren.length > 0);
      const propTop = 18 + index * propStep;
      propNode.style.left = `${propX + depths.get(prop) * chainColumnStep}px`;
      propNode.style.top = `${propTop}px`;
      propNode.style.width = `${propWidth}px`;
      lane.append(propNode);
      propNodes.push({ prop, node: propNode, top: propTop, depth: depths.get(prop), visibleChildren });
    });

    const portNodes = [];
    for (const [index, port] of controller.ports.entries()) {
      const row = createPortNode(port, index);
      card.querySelector(".diagram-ports").append(row);
      portNodes.push({
        port,
        pin: row.querySelector(".diagram-pin"),
        color: WIRE_COLORS[index % WIRE_COLORS.length]
      });
    }

    lanes.push({ controller, card, propNodes, portNodes });
    laneTop += laneHeight;
    controllerMap.append(lane);
  }

  const width = propX + maxChainDepth * chainColumnStep + propWidth + 48;
  const boardHeight = Math.max(laneTop + 8, 320);
  controllerMap.style.position = "relative";
  controllerMap.style.width = `${width}px`;
  controllerMap.style.height = `${boardHeight}px`;
  const wires = document.createElementNS("http://www.w3.org/2000/svg", "svg");
  wires.setAttribute("class", "diagram-wires");
  wires.setAttribute("viewBox", `0 0 ${width} ${boardHeight}`);
  wires.setAttribute("width", String(width));
  wires.setAttribute("height", String(boardHeight));
  wires.setAttribute("aria-hidden", "true");

  const boardRect = controllerMap.getBoundingClientRect();
  for (const lane of lanes) {
    const portColors = new Map(lane.portNodes.map(({ port, color }) => [port.port, color]));
    const propByModel = new Map(lane.propNodes.map((entry) => [entry.prop, entry]));
    for (const portNode of lane.portNodes) {
      portNode.pin.style.setProperty("--wire-color", portNode.color);
      const directProps = lane.propNodes.filter(({ prop }) =>
        prop.port === portNode.port.port && !propByModel.has(prop.chainParent)
      );
      for (const entry of directProps) {
        appendDiagramWire(
          wires,
          portNode.pin,
          lane.card,
          entry.node,
          boardRect,
          portNode.color,
          false
        );
      }
    }
    for (const entry of lane.propNodes) {
      const parentEntry = propByModel.get(entry.prop.chainParent);
      if (!parentEntry) continue;
      const root = getChainRoot(entry.prop, propByModel);
      appendDiagramWire(
        wires,
        parentEntry.node.querySelector(".prop-output-pin"),
        parentEntry.node,
        entry.node,
        boardRect,
        portColors.get(root.port) || WIRE_COLORS[0],
        true
      );
    }
  }
  controllerMap.prepend(wires);
}

function orderPropsForDiagram(props) {
  const visible = new Set(props);
  const ordered = [];
  const visited = new Set();
  function addChain(prop) {
    if (visited.has(prop)) return;
    visited.add(prop);
    ordered.push(prop);
    for (const child of [...prop.chainChildren].sort((a, b) => a.name.localeCompare(b.name))) {
      if (visible.has(child)) addChain(child);
    }
  }
  const roots = props
    .filter((prop) => !visible.has(prop.chainParent))
    .sort((a, b) => a.name.localeCompare(b.name));
  for (const root of roots) addChain(root);
  for (const prop of [...props].sort((a, b) => a.name.localeCompare(b.name))) addChain(prop);
  return ordered;
}

function getChainRoot(prop, visibleProps) {
  let current = prop;
  const visited = new Set();
  while (visibleProps.has(current.chainParent) && !visited.has(current)) {
    visited.add(current);
    current = current.chainParent;
  }
  return current;
}

function getChainDepth(prop, visibleProps) {
  let depth = 0;
  let current = prop;
  const visited = new Set();
  while (visibleProps.has(current.chainParent) && !visited.has(current)) {
    visited.add(current);
    current = current.chainParent;
    depth += 1;
  }
  return depth;
}

function appendDiagramWire(svg, sourcePin, sourceNode, targetNode, boardRect, color, chained) {
  if (!sourcePin) return;
  const sourcePinRect = sourcePin.getBoundingClientRect();
  const sourceRect = sourceNode.getBoundingClientRect();
  const targetRect = targetNode.getBoundingClientRect();
  const sourceX = sourceRect.right - boardRect.left;
  const sourceY = sourcePinRect.top - boardRect.top + sourcePinRect.height / 2;
  const targetX = targetRect.left - boardRect.left;
  const targetY = targetRect.top - boardRect.top + targetRect.height / 2;
  const bend = chained
    ? sourceX + Math.max(24, (targetX - sourceX) * 0.5)
    : sourceX + (targetX - sourceX) * 0.53;
  const path = document.createElementNS("http://www.w3.org/2000/svg", "path");
  path.setAttribute("d", `M ${sourceX} ${sourceY} C ${bend} ${sourceY}, ${bend} ${targetY}, ${targetX} ${targetY}`);
  path.setAttribute("stroke", color);
  path.setAttribute("class", chained ? "diagram-wire diagram-wire-chain" : "diagram-wire");
  svg.append(path);
}

function createControllerNode(controller) {
  const card = createElement("article", "diagram-controller");
  const header = createElement("header", "controller-header");
  const row = createElement("div", "controller-heading-row");
  const identity = document.createElement("div");
  identity.append(
    createElement("h3", "controller-name", controller.name),
    createElement("p", "controller-type", controller.vendor || controller.model
      ? [controller.vendor, controller.model, controller.variant].filter(Boolean).join(" · ")
      : "Controller details not in network XML")
  );
  row.append(identity, createElement("span", "controller-id", controller.type || "Controller"));
  header.append(row);
  const meta = [
    controller.ip ? `IP ${controller.ip}` : "IP not specified",
    `${controller.props.length} props`,
    `${controller.pixels.toLocaleString()} pixels${controller.unknownPixelProps ? ` + ${controller.unknownPixelProps} unknown` : ""}`
  ]
    .filter(Boolean).join(" · ");
  header.append(createElement("p", "controller-meta", meta));
  const body = createElement("div", "diagram-controller-body");
  const outputTitle = createElement("p", "diagram-output-title", "OUTPUTS");
  const portList = createElement("div", "diagram-ports");
  if (!controller.ports.length) {
    portList.append(createElement("p", "diagram-no-ports", "No assigned outputs"));
  }
  body.append(outputTitle, portList);
  card.append(header, renderSoftwareVersion(controller), renderPowerSettings(controller), body);
  return card;
}

function createPortNode(port, index) {
  const row = createElement("div", "diagram-port");
  row.style.setProperty("--wire-color", WIRE_COLORS[index % WIRE_COLORS.length]);
  const details = createElement(
    "span",
    "diagram-port-details",
    `Port ${port.port} · ${port.props.length} prop${port.props.length === 1 ? "" : "s"} · ${port.pixels.toLocaleString()} px`
  );
  const pin = createElement("span", "diagram-pin");
  row.append(details, pin);
  return row;
}

function createPropNode(prop, hasChainChildren) {
  const node = createElement("article", "diagram-prop");
  const pin = createElement("span", "diagram-pin prop-pin");
  pin.title = `Input from ${prop.chainParent ? prop.chainParent.name : `controller port ${prop.port}`}`;
  pin.setAttribute("aria-label", pin.title);
  const detail = document.createElement("div");
  detail.className = "diagram-prop-details";
  const chainDescription = prop.chainParent ? ` · chained from ${prop.chainParent.name}` : "";
  detail.append(
    createElement("h4", "diagram-prop-name", prop.name),
    createElement("p", "diagram-prop-meta", `${prop.type} · Port ${prop.port}${chainDescription}`)
  );
  const count = prop.pixels === null ? "Pixel count unknown" : `${prop.pixels.toLocaleString()} px`;
  node.append(pin, detail, createElement("span", "diagram-prop-count", count));
  if (hasChainChildren) {
    const output = createElement("span", "diagram-pin prop-output-pin");
    output.title = "Output to chained prop";
    output.setAttribute("aria-label", output.title);
    node.append(output);
  }
  node.append(createElement("span", "diagram-led-strip"));
  return node;
}

function renderSoftwareVersion(controller) {
  const section = createElement("section", "version-section");
  const label = document.createElement("label");
  label.className = "version-label";
  const versionLabel = getVersionLabel(controller);
  label.append(createElement("span", "", versionLabel));
  const input = document.createElement("input");
  input.type = "text";
  input.className = "version-input";
  input.maxLength = 80;
  input.placeholder = "Enter installed version";
  input.value = getSettings(controller).softwareVersion;
  input.setAttribute("aria-label", `${versionLabel} for ${controller.name}`);
  input.addEventListener("change", () => {
    const settings = getSettings(controller);
    controllerSettings[controller.id] = { ...settings, softwareVersion: input.value.trim() };
    persistPowerSettings();
  });
  label.append(input);
  section.append(label);
  return section;
}

function renderPowerSettings(controller) {
  const section = createElement("section", "psu-section");
  const settings = getSettings(controller);
  const controls = createElement("div", "psu-controls");
  controls.append(createElement("span", "psu-title", "POWER SUPPLIES"));
  const inputGroup = createElement("div", "psu-input-group");
  const countLabel = document.createElement("label");
  countLabel.textContent = "Count";
  const countInput = document.createElement("input");
  countInput.type = "number";
  countInput.min = "0";
  countInput.max = "24";
  countInput.step = "1";
  countInput.value = String(settings.count);
  countInput.className = "psu-count";
  countInput.setAttribute("aria-label", `Power supply count for ${controller.name}`);
  countLabel.append(countInput);
  inputGroup.append(countLabel);
  controls.append(inputGroup);
  section.append(controls);

  const supplyList = createElement("div", "psu-list");
  if (settings.count === 0) {
    supplyList.append(createElement("span", "psu-item", "Set count to configure supplies"));
  }
  for (let index = 0; index < settings.count; index += 1) {
    const item = createElement("label", "psu-item");
    item.append(document.createTextNode(`PSU ${index + 1}`));
    const select = document.createElement("select");
    select.append(new Option("Select", ""), new Option("350 W", "350"), new Option("600 W", "600"));
    select.value = settings.types[index];
    select.className = "psu-wattage";
    select.setAttribute("aria-label", `Power supply ${index + 1} wattage for ${controller.name}`);
    select.addEventListener("change", () => {
      saveSupplySettings(controller, countInput, supplyList);
    });
    item.append(select);
    const voltage = document.createElement("select");
    voltage.className = "psu-voltage";
    voltage.setAttribute("aria-label", `Power supply ${index + 1} voltage for ${controller.name}`);
    voltage.append(new Option("V", ""), new Option("5 V", "5"), new Option("12 V", "12"));
    voltage.value = settings.voltages[index];
    voltage.addEventListener("change", () => {
      saveSupplySettings(controller, countInput, supplyList);
    });
    item.append(voltage);
    supplyList.append(item);
  }
  const total = settings.types.reduce((sum, type) => sum + (Number(type) || 0), 0);
  if (total) supplyList.append(createElement("span", "psu-total", `${total.toLocaleString()} W configured`));
  section.append(supplyList);
  countInput.addEventListener("change", () => {
    const parsed = Number(countInput.value);
    if (!Number.isInteger(parsed) || parsed < 0 || parsed > 24) {
      countInput.setCustomValidity("Enter a whole number from 0 to 24.");
      countInput.reportValidity();
      countInput.value = String(settings.count);
      return;
    }
    countInput.setCustomValidity("");
    const old = getSettings(controller);
    controllerSettings[controller.id] = {
      count: parsed,
      types: Array.from({ length: parsed }, (_, index) => old.types[index] || ""),
      voltages: Array.from({ length: parsed }, (_, index) => old.voltages[index] || ""),
      softwareVersion: old.softwareVersion
    };
    persistPowerSettings();
    renderMap();
  });
  return section;
}

function saveSupplySettings(controller, countInput) {
  const count = Number(countInput.value);
  const supplyItems = [...countInput.closest(".psu-section").querySelectorAll(".psu-item")];
  const types = supplyItems.map((item) => item.querySelector(".psu-wattage").value);
  const voltages = supplyItems.map((item) => item.querySelector(".psu-voltage").value);
  controllerSettings[controller.id] = { ...getSettings(controller), count, types, voltages };
  persistPowerSettings();
  renderMap();
}

function renderStats(stats) {
  const grid = byId("stats-grid");
  grid.replaceChildren(...stats.map(([label, value, caption]) => {
    const card = createElement("div", "stat-card");
    card.append(
      createElement("p", "stat-label", label),
      createElement("p", "stat-value", String(value)),
      createElement("p", "stat-caption", caption)
    );
    return card;
  }));
}

function createElement(tag, className, text) {
  const element = document.createElement(tag);
  if (className) element.className = className;
  if (text !== undefined) element.textContent = text;
  return element;
}

function exportCsv() {
  if (!currentMap) return;
  const rows = [["Controller", "Vendor", "Model", "Variant", "IP address", "Version type", "Software version", "Controller total pixels", "Port", "Prop", "Prop type", "Prop pixels", "PSU count", "PSU wattages", "PSU voltages"]];
  for (const controller of currentMap.controllers) {
    const settings = getSettings(controller);
    const softwareVersion = settings.softwareVersion;
    const versionLabel = getVersionLabel(controller);
    if (!controller.props.length) {
      rows.push([
        controller.name, controller.vendor, controller.model, controller.variant,
        controller.ip, versionLabel, softwareVersion, controller.pixels, "", "", "", "", settings.count,
        settings.types.map((type) => type ? `${type} W` : "Unspecified").join("; "),
        settings.voltages.map((voltage) => voltage ? `${voltage} V` : "Unspecified").join("; ")
      ]);
      continue;
    }
    for (const port of controller.ports) {
      for (const prop of port.props) {
        rows.push([
          controller.name, controller.vendor, controller.model, controller.variant, controller.ip,
          versionLabel, softwareVersion, controller.pixels, port.port, prop.name, prop.type,
          prop.pixels === null ? "" : prop.pixels,
          settings.count,
          settings.types.map((type) => type ? `${type} W` : "Unspecified").join("; "),
          settings.voltages.map((voltage) => voltage ? `${voltage} V` : "Unspecified").join("; ")
        ]);
      }
    }
  }
  const csv = rows.map((row) => row.map(csvCell).join(",")).join("\r\n");
  const link = document.createElement("a");
  link.href = URL.createObjectURL(new Blob([csv], { type: "text/csv;charset=utf-8" }));
  link.download = "xlights-controller-power-map.csv";
  link.click();
  window.setTimeout(() => URL.revokeObjectURL(link.href), 1000);
}

function csvCell(value) {
  const text = String(value ?? "");
  return `"${text.replaceAll('"', '""')}"`;
}
