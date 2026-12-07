# xLights Controller Power Map

A no-install, browser-only tool for drawing an xLights controller wiring diagram with color-coded connections from controller output ports to assigned props. It reads `xlights_networks.xml` and `xlights_rgbeffects.xml`, calculates pixel totals, and lets you record controller software versions and the count and wattage of each physical power supply.

Props linked with xLights `ModelChain` are drawn in sequence: the controller output feeds the first prop, followed by connections from each chained prop to the next.

## Run it in a browser

Open `index.html` in a current desktop browser. Choose:

- `xlights_networks.xml` for controller names, vendors, models, and protocols
- `xlights_rgbeffects.xml` for prop assignments and port connections

The keybindings XML is not used. Files are parsed locally in the browser and are not sent to a server. Search the wiring diagram, print it or save it as PDF, or export controller IPs, versions, pixel totals, and port/prop details to CSV. Use **Add report logo** to include a PNG, JPEG, or WebP logo on printed/PDF reports. Logos are read locally and limited to 5 MB. Power supply counts and wattages, plus manually entered software versions, are saved in this browser's local storage and cleared when a new set of XML files is successfully loaded.

## Build the Windows app

Install Node.js 20.19 or newer, then run:

```powershell
npm install
npm start
npm run dist:win
```

The final command creates a portable Windows x64 executable under `release/`. The desktop app uses Electron to package the existing local interface; it does not upload XML or logo files. Use **Print** and choose **Save as PDF** to create a report with the optional logo.

## Pixel counts and power supplies

Pixel counts use the explicit xLights `PixelCount` when available, otherwise common model dimensions (strings, arches, candy canes, and cubes) or the custom model node layout. DMX moving-head fixtures are shown as non-pixel fixtures. Props without enough layout data are marked as unknown instead of being assigned a guessed count.

The XML does not record physical PSU inventory, wattage, voltage, or enclosure configuration. Controller boards can be installed in different enclosures and powered differently, so the tool does not guess the number of supplies for a controller model. Enter the actual supply count and select `350 W` or `600 W` and `5 V` or `12 V` for each one. The total shown is the sum of those nameplate wattages; it is not an estimate of pixel load, usable output, or electrical safety.

The network XML provides controller IP addresses, but its `Version` attribute is the xLights controller-record schema version, not device software. Enter the installed FPP version for FPP-based controllers and the firmware version for other controllers in the controller card. The app does not connect to devices to query versions.
