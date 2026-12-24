import {useContext} from "react";
import {OrbitMapMode} from "@/platform/lab/OrbitMapMode.js";
import SolarSystemSimulator from "../solar-system/SolarSystemSimulator";

export default function SolarSystemV2() {
  const mapOnly=useContext(OrbitMapMode);
  return <SolarSystemSimulator v2 mapOnly={mapOnly} />;
}
