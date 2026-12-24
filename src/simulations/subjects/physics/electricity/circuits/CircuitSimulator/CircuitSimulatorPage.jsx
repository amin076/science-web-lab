import { useLiveControls } from "@/platform/control/useLiveControls.js";
import React, { useRef, useState, useEffect } from "react";
import { createSafeToolExecutor, registerWebMcpTools, getDocumentModelContext } from "@/webmcp/registerWebMcpTools.js";
import { readEmbeddedMcpParameters } from "@/platform/agent";
import { COMPONENT_TYPES, DEFAULT_VALUES, generateId } from "../CircuitUtils";
import {freePosition} from "./freePosition.js";
import CircuitHeader from "./CircuitHeader";
import Sidebar from "./Sidebar/Sidebar";
import PropertiesPanel from "./properties/PropertiesPanel";
import CircuitCanvas from "./Canvas/CircuitCanvas";
import LabsOverlay from "./Labs/LabsOverlay";
import "../CircuitStyles.css";
import { useCircuitReducer } from "./hooks/useCircuitReducer";
import { useCircuitInteraction } from "./hooks/useCircuitInteraction";
import { useSimulationLoop } from "./hooks/useSimulationLoop";
import { useCircuitRenderer } from "./hooks/useCircuitRenderer";

export default function CircuitSimulatorPage() {
  const [state, dispatch] = useCircuitReducer();
  const [placementNotice,notifyPlacement]=useState("");
  const canvasRef = useRef(null);
  const initialMcpRef=useRef(null);
  if(!initialMcpRef.current)initialMcpRef.current=readEmbeddedMcpParameters("physics.electricity.circuits",{});
  const initialAppliedRef=useRef(false);
  useEffect(()=>{
    if(initialAppliedRef.current)return;
    initialAppliedRef.current=true;
    const initial=initialMcpRef.current;
    if(new URLSearchParams(window.location.search).has("remoteSessionId") || !initial.providedKeys.includes("componentType"))return;
    const rect=canvasRef.current?.getBoundingClientRect();
    const width=rect?.width||800,height=rect?.height||600;
    const type=initial.values.componentType;
    const x=Math.max(0,Math.min(width,initial.values.x??width/2));
    const y=Math.max(0,Math.min(height,initial.values.y??height/2));
    dispatch({type:"ADD_COMPONENT",compType:type,x,y});
  },[dispatch]);


  // Scope samples (Voltage/Current vs time) for the selected component.
  const [scopeSamples, setScopeSamples] = useState([]);

  // Step 3: Ground rule + educational message
  const [simWarning, setSimWarning] = useState("");
  const hasGround = state.components.some((c) => c.type === "ground");

  // Clear warning automatically once a Ground is added.
  useEffect(() => {
    if (hasGround && simWarning) setSimWarning("");
  }, [hasGround, simWarning]);

  const { onPointerDown, onPointerMove, onPointerUp, isTerminalConnected } =
    useCircuitInteraction({ state, dispatch, canvasRef });

  const { reset, advance, elapsed } = useSimulationLoop({ state, dispatch });

  useCircuitRenderer({ state, canvasRef, isTerminalConnected });

  useLiveControls("physics.electricity.circuits", {
    read: () => {
      const { components, connections, selectedId, results, isSimulating } = state;
      const indices = new Map(components.map((part, i) => [part.id, i]));
      const partIndex = indices.get(selectedId);
      const part = components[partIndex];
      const rect = canvasRef.current?.getBoundingClientRect();
      return {
        running: isSimulating, elapsedSeconds: elapsed.current, hasGround,
        canvas: { width: rect?.width, height: rect?.height },
        parameters: part ? { partIndex, componentType: part.type, x: part.x, y: part.y,
          rotation: part.rotation, ...part.props } : { componentType: null },
        components: components.map(({ type, x, y, rotation, props }, i) => ({ partIndex: i, type, x, y, rotation, props })),
        connections: connections.map((w, wireIndex) => ({
          wireIndex, partIndex: indices.get(w.fromComponent), toIndex: indices.get(w.toComponent),
          fromTerminal: w.fromTerminal, toTerminal: w.toTerminal,
        })),
        results: results && { isComplete: results.isComplete,
          components: components.map((p, i) => ({ partIndex: i, ...results.components?.[p.id] })) },
      };
    },
    configure: (patch) => {
      const { operation = "add", componentType, x, y, rotation, partIndex, toIndex, wireIndex,
        fromTerminal, toTerminal, ...props } = patch;
      const { components, connections } = state;
      if ((operation==="add"&&components.length>=24)||(operation==="connect"&&connections.length>=48))
        throw Error("Session circuit size limit");
      const part = components[partIndex];
      if (operation !== "add" && operation !== "disconnect" && !part) throw Error("Unknown part");
      if (operation === "select") {
        dispatch({ type: "SELECT", id: part.id });
        return;
      }
      if (operation === "disconnect") {
        const wire = connections[wireIndex];
        if (!wire) throw Error("Unknown wire");
        dispatch({ type: "DELETE_CONNECTION", id: wire.id });
      } else if (operation === "remove") {
        dispatch({ type: "DELETE_COMPONENT", id: part.id });
      } else if (operation === "connect") {
        const other = components[toIndex];
        if (!other || other.id === part.id) throw Error("Invalid connection");
        const fromComponent = part.id, toComponent = other.id;
        const duplicate = connections.some((w) =>
          (w.fromComponent === fromComponent && w.toComponent === toComponent &&
            w.fromTerminal === fromTerminal && w.toTerminal === toTerminal) ||
          (w.fromComponent === toComponent && w.toComponent === fromComponent &&
            w.fromTerminal === toTerminal && w.toTerminal === fromTerminal));
        if (duplicate) throw Error("Wire already exists");
        dispatch({ type: "ADD_CONNECTION", connection: {
          id: generateId(), fromComponent, toComponent, fromTerminal, toTerminal,
        } });
      } else {
        const type = operation === "add" ? componentType : part.type;
        if (!Object.hasOwn(DEFAULT_VALUES, type) ||
            Object.keys(props).some((key) => !Object.hasOwn(DEFAULT_VALUES[type], key) || key === "unit")) {
          throw Error("Unsupported component property");
        }
        const rect = canvasRef.current?.getBoundingClientRect();
        if (!rect?.width || !rect.height || x > rect.width || y > rect.height) throw Error("Invalid canvas coordinates");
        const id = part?.id ?? generateId();
        const position = operation === "add" ? freePosition(components, rect.width, rect.height, x, y)
          : { x: x ?? part.x, y: y ?? part.y };
        if (!position) throw Error("No free position");
        if (operation === "add") dispatch({ type: "ADD_COMPONENT", compType: type, id, ...position });
        dispatch({ type: "UPDATE_COMPONENT", id, patch: {
          ...position, rotation: rotation ?? part?.rotation ?? 0, props,
        } });
        dispatch({ type: "SELECT", id });
      }
      reset(); // Readings from the previous topology are no longer valid.
    },
    advance: seconds => {
      if (!hasGround) throw Error("Ground required");
      advance(seconds);
    },
    play: () => {
      if (!hasGround) throw Error("Ground required");
      dispatch({ type: "SET_SIMULATING", value: true });
    },
    pause: () => dispatch({ type: "SET_SIMULATING", value: false }),
    reset,
  });

  const latestRef=useRef(state);
  latestRef.current=state;
  const actionRef=useRef({});
  actionRef.current={reset};
  const addedIdsRef=useRef([]);
  useEffect(()=>{
    const controller=new AbortController();
    const empty={type:"object",properties:{},additionalProperties:false};
    const componentTypes=Object.values(COMPONENT_TYPES);
    const snapshot=()=>({
      simulationId:"physics.electricity.circuits",
      isSimulating:latestRef.current.isSimulating,
      components:latestRef.current.components,
      connections:latestRef.current.connections,
      selectedId:latestRef.current.selectedId,
      results:latestRef.current.results,
      hasGround:latestRef.current.components.some(c=>c.type==="ground"),
    });
    const readValidComponent=(id)=>{
      const component=latestRef.current.components.find(c=>c.id===id);
      if(!component)throw Error("Unknown component: "+id);
      return component;
    };
    const tools=[
      {name:"esbiko_circuit_get_state",description:"Read circuit parts, connections, selected element, ground status and live simulation results.",
       inputSchema:empty,annotations:{readOnlyHint:true},
       execute:createSafeToolExecutor("circuit_get_state",async()=>snapshot())},
      {name:"esbiko_circuit_add_component",description:"Add a real battery, resistor, ground or other supported component onto the circuit canvas.",
       inputSchema:{type:"object",properties:{
         componentType:{type:"string",enum:componentTypes},
         x:{type:"number",minimum:0,maximum:3000},y:{type:"number",minimum:0,maximum:3000},
       },required:["componentType"],additionalProperties:false},
       execute:createSafeToolExecutor("circuit_add_component",async({componentType,x,y})=>{
         if(!componentTypes.includes(componentType))throw Error("Invalid component type");
         const rect=canvasRef.current?.getBoundingClientRect();
         const width=rect?.width||800,height=rect?.height||600;
         if(x!==undefined && (!Number.isFinite(x)||x<0||x>width))throw Error("Invalid x coordinate");
         if(y!==undefined && (!Number.isFinite(y)||y<0||y>height))throw Error("Invalid y coordinate");
         const id=generateId();
         const position=freePosition(latestRef.current.components,width,height,x,y);
         if(!position)throw Error("No free position. Move a part or specify coordinates.");
         const comp={id,type:componentType,...position,rotation:0,props:{...DEFAULT_VALUES[componentType]}};
         dispatch({type:"ADD_COMPONENT",compType:componentType,x:comp.x,y:comp.y,id});
         return {id,componentType,x:comp.x,y:comp.y};
       })},
      {name:"esbiko_circuit_update_component",description:"Modify existing circuit element position, angle, or supported component property.",
       inputSchema:{type:"object",properties:{
         id:{type:"string"},x:{type:"number"},y:{type:"number"},rotation:{type:"number"},
         props:{type:"object"},
       },required:["id"],additionalProperties:false},
       execute:createSafeToolExecutor("circuit_update_component",async({id,x,y,rotation,props})=>{
         const comp=readValidComponent(id);
         const patch={};
         const rect=canvasRef.current?.getBoundingClientRect();
         const width=rect?.width||800,height=rect?.height||600;
         if(x!==undefined){if(!Number.isFinite(x)||x<0||x>width)throw Error("Invalid x");patch.x=x;}
         if(y!==undefined){if(!Number.isFinite(y)||y<0||y>height)throw Error("Invalid y");patch.y=y;}
         if(rotation!==undefined){if(!Number.isInteger(rotation)||rotation<0||rotation>=360||rotation%90)throw Error("Invalid rotation");patch.rotation=rotation;}
         if(props!==undefined){
           if(!props||typeof props!=="object"||Array.isArray(props))throw Error("Invalid props");
           for(const [key,value] of Object.entries(props)){
             if(!(key in DEFAULT_VALUES[comp.type]))throw Error("Unknown component property "+key);
             const previous=DEFAULT_VALUES[comp.type][key];
             if(typeof value!==typeof previous)throw Error("Invalid component property type");
             if(typeof value==="number"&&(!Number.isFinite(value)||value<0||value>1e9))throw Error("Invalid component property value");
           }
           patch.props=props;
         }
         dispatch({type:"UPDATE_COMPONENT",id,patch});
         return {id,updated:patch};
       })},
      {name:"esbiko_circuit_connect",description:"Connect a left/right terminal on each of two existing circuit elements.",
       inputSchema:{type:"object",properties:{
         fromId:{type:"string"},toId:{type:"string"},
         fromTerminal:{type:"string",enum:["left","right"]},toTerminal:{type:"string",enum:["left","right"]},
       },required:["fromId","toId","fromTerminal","toTerminal"],additionalProperties:false},
       execute:createSafeToolExecutor("circuit_connect",async({fromId,toId,fromTerminal,toTerminal})=>{
         readValidComponent(fromId);readValidComponent(toId);
         if(fromId===toId)throw Error("Cannot connect a component to itself");
         if(!["left","right"].includes(fromTerminal)||!["left","right"].includes(toTerminal))throw Error("Invalid terminal");
         if(latestRef.current.connections.some(w=>
           w.fromComponent===fromId&&w.toComponent===toId&&w.fromTerminal===fromTerminal&&w.toTerminal===toTerminal))
           throw Error("Connection already exists");
         const connection={id:generateId(),fromComponent:fromId,toComponent:toId,fromTerminal,toTerminal};
         dispatch({type:"ADD_CONNECTION",connection});return connection;
       })},
      {name:"esbiko_circuit_delete_component",description:"Delete a component and all connected wires.",
       inputSchema:{type:"object",properties:{id:{type:"string"}},required:["id"],additionalProperties:false},
       execute:createSafeToolExecutor("circuit_delete_component",async({id})=>{
         readValidComponent(id);dispatch({type:"DELETE_COMPONENT",id});return {deleted:id};
       })},
      {name:"esbiko_circuit_set_playback",description:"Start or pause circuit solving; ground required before starting.",
       inputSchema:{type:"object",properties:{running:{type:"boolean"}},required:["running"],additionalProperties:false},
       execute:createSafeToolExecutor("circuit_set_playback",async({running})=>{
         if(typeof running!=="boolean")throw Error("running must be boolean");
         if(running&&!latestRef.current.components.some(c=>c.type==="ground"))throw Error("Circuit requires Ground");
         dispatch({type:"SET_SIMULATING",value:running});return {running};
       })},
      {name:"esbiko_circuit_reset",description:"Reset circuit simulation without deleting components.",
       inputSchema:empty,execute:createSafeToolExecutor("circuit_reset",async()=>{
         actionRef.current.reset();return {reset:true};
       })},
      {name:"esbiko_circuit_select",description:"Select or clear a real circuit component in the properties editor.",
       inputSchema:{type:"object",properties:{id:{type:["string","null"]}},required:["id"],additionalProperties:false},
       execute:createSafeToolExecutor("circuit_select",async({id})=>{
         if(id!==null)readValidComponent(id);
         dispatch({type:"SELECT",id});return {selectedId:id};
       })},
      {name:"esbiko_circuit_rotate",description:"Rotate an existing circuit component by 90 degrees.",
       inputSchema:{type:"object",properties:{id:{type:"string"}},required:["id"],additionalProperties:false},
       execute:createSafeToolExecutor("circuit_rotate",async({id})=>{
         const comp=readValidComponent(id);dispatch({type:"ROTATE_COMPONENT",id});
         return {id,rotation:(comp.rotation+90)%360};
       })},
      {name:"esbiko_circuit_delete_connection",description:"Remove a real wire by its current connection ID.",
       inputSchema:{type:"object",properties:{id:{type:"string"}},required:["id"],additionalProperties:false},
       execute:createSafeToolExecutor("circuit_delete_connection",async({id})=>{
         if(!latestRef.current.connections.some(c=>c.id===id))throw Error("Unknown wire ID");
         dispatch({type:"DELETE_CONNECTION",id});return {deleted:id};
       })},
      {name:"esbiko_circuit_open_lab",description:"Open an existing capacitor, resistor, inductor or LED design panel.",
       inputSchema:{type:"object",properties:{lab:{type:"string",enum:["capacitor","resistor","inductor","led"]}},
         required:["lab"],additionalProperties:false},
       execute:createSafeToolExecutor("circuit_open_lab",async({lab})=>{
         if(!["capacitor","resistor","inductor","led"].includes(lab))throw Error("Unknown design lab");
         dispatch({type:"OPEN_LAB",lab});return {lab};
       })},
      {name:"esbiko_circuit_close_lab",description:"Close the circuit component design panel.",
       inputSchema:empty,
       execute:createSafeToolExecutor("circuit_close_lab",async()=>{
         dispatch({type:"CLOSE_LAB"});return {closed:true};
       })},
      {name:"esbiko_circuit_clear",description:"Delete all components and connections.",
       inputSchema:empty,execute:createSafeToolExecutor("circuit_clear",async()=>{
         dispatch({type:"CLEAR_ALL"});return {cleared:true};
       })},
    ];
    registerWebMcpTools({modelContext:getDocumentModelContext(),tools,signal:controller.signal})
      .catch(error=>{if(!controller.signal.aborted)console.warn("Circuit WebMCP",error);});
    return ()=>controller.abort();
  },[dispatch]);

  // Clear scope when simulation stops or probe changes.
  useEffect(() => {
    if (!state.isSimulating) {
      setScopeSamples([]);
      return;
    }
    // When the user changes selected component (probe), clear the scope window.
    setScopeSamples([]);
  }, [state.isSimulating, state.selectedId]);

  useEffect(() => {
    // Collect scope samples from the selected component (probe).
    if (!state.isSimulating) return;
    if (!state.selectedId) return;

    const r = state.results?.components?.[state.selectedId];
    if (!r) return;

    setScopeSamples((prev) => {
      const next = [
        ...prev,
        {
          t: performance.now() / 1000,
          v: r.voltageDrop,
          i: r.current,
        },
      ];

      // Keep last ~900 samples (~15s at ~60fps)
      if (next.length > 900) next.splice(0, next.length - 900);
      return next;
    });
  }, [state.isSimulating, state.selectedId, state.results]);

  const handleToggleSim = () => {
    const goingToStart = !state.isSimulating;

    // Prevent starting without Ground (more educational, avoids floating circuits).
    if (goingToStart && !hasGround) {
      setSimWarning(
        "To start the simulation, please add a Ground component to the circuit."
      );
      return;
    }

    setSimWarning("");
    dispatch({ type: "SET_SIMULATING", value: goingToStart });
  };

  const handleAddComponent = (compType) => {
    const canvas = canvasRef.current;

    // DPR note:
    // canvas.width/height are device pixels after DPR scaling.
    // Use DOMRect (CSS pixels) for placing components visually.
    const rect = canvas?.getBoundingClientRect();
    const position=freePosition(state.components,rect?.width||800,rect?.height||600);
    if(!position){
      notifyPlacement("No free position. Move a part or enlarge the workspace.");
      return;
    }
    notifyPlacement("");
    dispatch({type:"ADD_COMPONENT",compType,...position});
  };

  const handleReset = () => {
    setScopeSamples([]); // keep scope clean
    reset();
  };

  const handleClearAll = () => {
    setScopeSamples([]);
    dispatch({ type: "CLEAR_ALL" });
  };

  return (
    <div className="circuit-root relative flex flex-col w-full h-full min-w-0 bg-[#1a1a2e] text-white font-sans overflow-y-auto xl:overflow-hidden">
      {placementNotice && <button type="button" role="status" onClick={()=>notifyPlacement("")}
        style={{position:"absolute",zIndex:30,top:10,right:10,background:"#173950",color:"white",padding:10}}>{placementNotice} ×</button>}
      <CircuitHeader />

      {state.lab && (
        <LabsOverlay
          lab={state.lab}
          onClose={() => dispatch({ type: "CLOSE_LAB" })}
        />
      )}

      {/* Ground warning banner */}
      {simWarning && (
        <div className="mx-4 mt-2 mb-2 rounded-lg border border-yellow-500/30 bg-yellow-500/10 px-4 py-2 text-yellow-200 text-sm">
          ⚠️ {simWarning}
        </div>
      )}

      <div className="flex flex-col xl:flex-row flex-1 min-w-0 xl:min-h-0 gap-2 xl:gap-0">
        <div className="order-2 xl:order-first min-w-0"><Sidebar
          isSimulating={state.isSimulating}
          onAdd={handleAddComponent}
          onToggleSim={handleToggleSim}
          onReset={handleReset}
          onClear={handleClearAll}
          onOpenLab={(lab) => dispatch({ type: "OPEN_LAB", lab })}
        /></div>

        <div data-esbiko-circuit-stage className="order-first xl:order-none w-full h-[min(58dvh,520px)] min-h-[290px] xl:h-full xl:min-h-0 min-w-0 xl:flex-1 overflow-hidden"><CircuitCanvas
          canvasRef={canvasRef}
          onPointerDown={onPointerDown}
          onPointerMove={onPointerMove}
          onPointerUp={onPointerUp}
        /></div>

        <div className="order-3 xl:order-none min-w-0"><PropertiesPanel
          components={state.components}
          connections={state.connections}
          selectedId={state.selectedId}
          scopeSamples={scopeSamples}
          onClearScope={() => setScopeSamples([])}
          onSelect={(id) => dispatch({ type: "SELECT", id })}
          onRotate={(id) => dispatch({ type: "ROTATE_COMPONENT", id })}
          onUpdateProps={(id, propsPatch) =>
            dispatch({
              type: "UPDATE_COMPONENT",
              id,
              patch: { props: propsPatch },
            })
          }
          onDeleteComponent={(id) => dispatch({ type: "DELETE_COMPONENT", id })}
          onDeleteConnection={(id) =>
            dispatch({ type: "DELETE_CONNECTION", id })
          }
        /></div>
      </div>
    </div>
  );
}
