const index = { type: "integer", minimum: 0, maximum: 255 };
const terminal = { type: "string", enum: ["left", "right"] };
const numeric = (minimum, maximum = 1e9) => ({ type: "number", minimum, maximum });
const settings = {
  rotation: { type: "integer", enum: [0, 90, 180, 270] },
  voltage: numeric(0), frequency: numeric(0), resistance: numeric(1e-6),
  capacitance: numeric(1e-6), inductance: numeric(1e-6), closed: { type: "boolean" },
  forwardVoltage: numeric(0, 100), color: { type: "string", enum: ["red", "green", "blue", "yellow", "white"] },
};
const operations = {
  add: ["componentType", "x", "y", ...Object.keys(settings)],
  update: ["partIndex", "x", "y", ...Object.keys(settings)],
  select: ["partIndex"], remove: ["partIndex"],
  connect: ["partIndex", "toIndex", "fromTerminal", "toTerminal"],
  disconnect: ["wireIndex"],
};
const circuitFields = {
  operation: { type: "string", enum: Object.keys(operations) },
  partIndex: index, toIndex: index, wireIndex: index,
  fromTerminal: terminal, toTerminal: terminal, ...settings,
};
export const electricity = {
  "physics.electricity.coulomb-law-2d": {
    keys: ["q1", "q2", "x1", "y1", "x2", "y2", "k", "showField", "showFlux"],
    properties: { showField: { type: "boolean" }, showFlux: { type: "boolean" } },
    probe: { q2: 3 }, playback: true, advance: true,
    notes: "Charges in microcoulombs; positions in metres; k in billions of N m²/C². force.newtons is the measured magnitude, null at singular separation. Playback and advance use illustrative scaled motion. Each paused segment starts from rest. Reset restores positions.",
  },
  "physics.electricity.circuits": {
    keys: ["componentType", "x", "y", ...Object.keys(circuitFields)], properties: circuitFields,
    probe: { componentType: "ground" }, playback: true, advance: true,
    validate(p) {
      const op = p.operation ?? "add";
      const fields = Object.keys(p).filter((key) => key !== "operation");
      if (!fields.every((key) => operations[op].includes(key))) return false;
      if (op === "add") return !!p.componentType;
      if (op === "update") return p.partIndex !== undefined && fields.length > 1;
      return fields.length === operations[op].length && (op !== "connect" || p.partIndex !== p.toIndex);
    },
    notes: "One operation per configure. Default add requires componentType. Use zero-based partIndex for update/select/remove or connect with toIndex and both terminals. Disconnect by wireIndex. Read indices again after deletion. CSS pixels, V, Hz, ohm, µF, mH. Play and advance require ground. Limit 24 parts and 48 wires. Advance uses 120 Hz substeps; avoid high-frequency aliasing. Reset clears solver data only.",
  },
};
