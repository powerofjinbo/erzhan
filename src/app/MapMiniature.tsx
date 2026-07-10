import { LocateFixed } from "lucide-react";
import type { Faction, Region } from "../game/types";

interface MapMiniatureProps {
  regions: Region[];
  viewFaction: Faction;
  selectedRegionId?: string | null;
  onResetView: () => void;
}

export default function MapMiniature({ regions, viewFaction, selectedRegionId, onResetView }: MapMiniatureProps) {
  return (
    <aside className="map-miniature" aria-label="Overview map">
      <header><span>SECTOR OVERVIEW</span><button onClick={onResetView} aria-label="Reset main map view"><LocateFixed size={12} /></button></header>
      <svg viewBox="0 0 1200 660" role="img" aria-label="Miniature map of the Smolensk corridor">
        {regions.map((region) => (
          <polygon
            key={region.id}
            points={region.polygon.map((point) => `${point.x},${point.y}`).join(" ")}
            className={`${region.controller === viewFaction ? "is-friendly" : "is-hostile"} ${selectedRegionId === region.id ? "is-selected" : ""}`}
          />
        ))}
        <rect className="map-miniature__viewport" x="26" y="22" width="1110" height="590" />
      </svg>
    </aside>
  );
}
