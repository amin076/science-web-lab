// src/pages/simulations/RunSimulation.jsx
import React, { Suspense, useEffect } from "react";
import {useRemoteSimulationSession} from "@/platform/control/useRemoteSimulationSession.js";
import {publishCameraSnapshot,clearCameraSnapshot} from "@/platform/agent/cameraSessionBus.js";
import threeCameraIds from "../../../functions/control/data/threeCameraIds.generated.json";
import { useParams, useNavigate } from "react-router-dom";
import { Box, Paper, Typography } from "@mui/material";
import LabFrame from "@/platform/lab/LabFrame";
import {isPrivateLab} from "@/platform/lab/private.js";
import SimulationLayout from "@/components/layout/SimulationLayout";
import { SafeAreaContainer } from "@/components/mobile";
import { simulationRegistry } from "@/simulations/registry";
import { unlockScroll } from "@/utils/scrollLock";
import { trackExperimentView } from "@/services/experimentStats";

function RemoteCameraRouteBridge() {
  // This hook attaches only when an authenticated MCP widget provides a session.
  useRemoteSimulationSession(snapshot => publishCameraSnapshot(snapshot));
  useEffect(() => () => clearCameraSnapshot(), []);
  return null;
}

export default function RunSimulation() {
  const { id } = useParams();
  const navigate = useNavigate();

  const SimulationComponent = Object.hasOwn(simulationRegistry, id) ? simulationRegistry[id] : null;

  useEffect(() => {
    if (isPrivateLab() || !id || !SimulationComponent) return;

    const trackView = async () => {
      try {
        await trackExperimentView(id);
      } catch (error) {
        console.warn("Experiment view tracking failed:", error);
      }
    };

    trackView();
  }, [id, SimulationComponent]);

  const handleBack = () => {
    unlockScroll(true);
    navigate("/experiments");
  };

  return (
    <SafeAreaContainer
      fullHeight
      edges={[]}
      sx={{ height: "100dvh", overflow: "hidden" }}
    >
      {threeCameraIds.includes(id) && id!=="physics.electricity.coulomb-law-3d" && <RemoteCameraRouteBridge key={id}/>}
      <SimulationLayout
        onBack={handleBack}
        fullHeight
        hideBackButton={Boolean(SimulationComponent)}
      >
        {!SimulationComponent ? (
          <Box sx={{ p: 3 }}>
            <Paper
              sx={{
                p: 3,
                borderRadius: 2,
                backgroundColor: "rgba(255,255,255,0.92)",
                maxWidth: 560,
                m: 2,
              }}
            >
              <Typography variant="h6" fontWeight={700} color="error">
                Simulation not found
              </Typography>

              <Typography variant="body2" sx={{ mt: 1 }} color="text.secondary">
                No simulation is registered for id: <b>{id}</b>
              </Typography>
            </Paper>
          </Box>
        ) : (
          <LabFrame id={id} key={id} onBack={handleBack}>
          <Suspense
            fallback={
              <Box
                sx={{
                  width: "100%",
                  height: "100%",
                  display: "grid",
                  placeItems: "center",
                  p: 2,
                }}
              >
                <Paper
                  sx={{
                    p: 5,
                    borderRadius: 3,
                    textAlign: "center",
                    backgroundColor: "rgba(255,255,255,0.92)",
                    maxWidth: 520,
                  }}
                >
                  <Typography variant="h6" fontWeight={700}>
                    Loading simulation...
                  </Typography>

                  <Typography
                    variant="body2"
                    color="text.secondary"
                    sx={{ mt: 1 }}
                  >
                    Please wait a moment.
                  </Typography>
                </Paper>
              </Box>
            }
          >
            <SimulationComponent />
          </Suspense>
          </LabFrame>
        )}
      </SimulationLayout>
    </SafeAreaContainer>
  );
}
