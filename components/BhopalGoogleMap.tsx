'use client';

import React, { useEffect, useState } from 'react';
import {
  AdvancedMarker,
  APIProvider,
  InfoWindow,
  Map as GoogleMapView,
  Pin,
  useAdvancedMarkerRef,
} from '@vis.gl/react-google-maps';
import { MapPin } from 'lucide-react';
import { Language, OfficerCluster, WardMetric } from '@/lib/types';
import {
  BHOPAL_CITY_CENTER,
  resolveClusterCoordinates,
  resolveWardCoordinates,
} from '@/src/lib/wardCoords';

interface MapPinItem {
  id: string;
  title: string;
  subtitle: string;
  meta: string;
  position: { lat: number; lng: number };
  tone: 'emerald' | 'amber' | 'crimson' | 'navy';
}

function getPinColors(tone: MapPinItem['tone'], isSelected: boolean) {
  if (isSelected) {
    return {
      background: '#1E3A8A',
      borderColor: '#0F172A',
      glyphColor: '#FFFFFF',
    };
  }
  switch (tone) {
    case 'emerald':
      return {
        background: '#006C49',
        borderColor: '#005137',
        glyphColor: '#BEFFDC',
      };
    case 'amber':
      return {
        background: '#D97706',
        borderColor: '#904D00',
        glyphColor: '#FFF8F2',
      };
    case 'crimson':
      return {
        background: '#BA1A1A',
        borderColor: '#93000A',
        glyphColor: '#FFDAD6',
      };
    default:
      return {
        background: '#1E3A8A',
        borderColor: '#00174B',
        glyphColor: '#DCE1FF',
      };
  }
}

function InteractiveAdvancedMarker({
  item,
  isSelected,
  onSelect,
}: {
  item: MapPinItem;
  isSelected: boolean;
  onSelect: (id: string) => void;
}) {
  const [markerRef, marker] = useAdvancedMarkerRef();
  const [infoOpen, setInfoOpen] = useState(false);
  const colors = getPinColors(item.tone, isSelected);

  return (
    <>
      <AdvancedMarker
        ref={markerRef}
        position={item.position}
        title={item.title}
        onClick={() => {
          onSelect(item.id);
          setInfoOpen(true);
        }}
      >
        <Pin
          background={colors.background}
          borderColor={colors.borderColor}
          glyphColor={colors.glyphColor}
          scale={isSelected ? 1.25 : 1}
        />
      </AdvancedMarker>
      {infoOpen && marker && (
        <InfoWindow
          anchor={marker}
          maxWidth={260}
          onCloseClick={() => setInfoOpen(false)}
        >
          <div className="p-1 text-slate-900">
            <p className="text-xs font-bold leading-snug">{item.title}</p>
            <p className="text-[11px] text-slate-600 mt-0.5">{item.subtitle}</p>
            <p className="font-mono text-[11px] font-semibold text-blue-900 mt-1">
              {item.meta}
            </p>
          </div>
        </InfoWindow>
      )}
    </>
  );
}

export function BhopalGoogleMap({
  mode,
  clusters = [],
  wards = [],
  selectedId,
  onSelectId,
  mapLayer = 'verified',
  language = 'en',
  heightClass = 'h-[340px]',
}: {
  mode: 'clusters' | 'wards';
  clusters?: OfficerCluster[];
  wards?: WardMetric[];
  selectedId?: string;
  onSelectId: (id: string) => void;
  mapLayer?: 'verified' | 'raw';
  language?: Language;
  heightClass?: string;
}) {
  const envMapsKey =
    process.env.NEXT_PUBLIC_GOOGLE_MAPS_API_KEY ||
    (typeof globalThis !== 'undefined'
      ? ((globalThis as Record<string, unknown>).GOOGLE_MAPS_API_KEY as
          | string
          | undefined)
      : undefined) ||
    '';
  const [apiKey, setApiKey] = useState<string>(envMapsKey);
  const [loadingKey, setLoadingKey] = useState<boolean>(!envMapsKey);

  useEffect(() => {
    if (envMapsKey) {
      return;
    }
    let cancelled = false;
    fetch('/api/maps-config')
      .then((res) => res.json())
      .then((data) => {
        if (!cancelled && data?.apiKey) {
          setApiKey(String(data.apiKey));
        }
      })
      .catch(() => {
        // Keep clean fallback message if Maps key config unavailable
      })
      .finally(() => {
        if (!cancelled) setLoadingKey(false);
      });
    return () => {
      cancelled = true;
    };
  }, [envMapsKey]);

  const items: MapPinItem[] =
    mode === 'clusters'
      ? clusters.map((c) => ({
          id: c.id,
          title: c.title,
          subtitle: `${c.ward} · ${c.department} (${c.mergedReports} reports)`,
          meta: `${c.clusterCode} · SLA ${c.slaDaysLeft}d · ${c.escalationLevel}`,
          position: resolveClusterCoordinates(c.gpsCoords, c.ward),
          tone:
            c.urgency === 'Critical'
              ? 'crimson'
              : c.urgency === 'High'
              ? 'amber'
              : c.sraStatus === 'Passed'
              ? 'emerald'
              : 'navy',
        }))
      : wards.map((w) => {
          const rate = mapLayer === 'verified' ? w.verifiedRate : w.rawRate;
          return {
            id: w.id,
            title: w.fullTitle,
            subtitle:
              mapLayer === 'verified'
                ? `${w.verifiedRepairs} citizen-verified of ${w.totalClosures} closures`
                : `${w.totalClosures} municipal closures recorded`,
            meta: `${rate}% ${
              mapLayer === 'verified' ? 'Dual-Key Verified' : 'Raw Closures'
            }`,
            position: resolveWardCoordinates(w.code),
            tone: rate >= 90 ? 'emerald' : rate >= 65 ? 'amber' : 'crimson',
          };
        });

  const selectedItem = items.find((i) => i.id === selectedId);
  const center = selectedItem?.position ?? BHOPAL_CITY_CENTER;

  if (loadingKey) {
    return (
      <div
        className={`w-full ${heightClass} rounded-xl bg-light-surface-container-low border border-light-outline-variant flex items-center justify-center text-xs font-semibold text-light-on-surface-variant`}
      >
        Initializing Google Maps Platform view...
      </div>
    );
  }

  if (!apiKey) {
    // Plot JanSetu's existing Bhopal ward/cluster pins on a normalized lat/lng grid
    const minLat = 23.185;
    const maxLat = 23.268;
    const minLng = 77.372;
    const maxLng = 77.475;

    const toPercent = (pos: { lat: number; lng: number }) => {
      const left = Math.min(90, Math.max(10, ((pos.lng - minLng) / (maxLng - minLng)) * 100));
      const top = Math.min(86, Math.max(14, (1 - (pos.lat - minLat) / (maxLat - minLat)) * 100));
      return { left: `${left.toFixed(1)}%`, top: `${top.toFixed(1)}%` };
    };

    const activeItem = selectedItem ?? items[0];

    return (
      <div
        className={`relative w-full ${heightClass} rounded-xl overflow-hidden border border-light-outline-variant bg-[#EBF2FA] flex flex-col justify-between`}
        role="region"
        aria-label="Bhopal Interactive Spatial Coordinate Map"
      >
        {/* Topographic Coordinate Grid Backdrop */}
        <svg
          aria-hidden="true"
          viewBox="0 0 600 320"
          preserveAspectRatio="none"
          className="absolute inset-0 w-full h-full pointer-events-none opacity-65"
        >
          <defs>
            <pattern id="bhopal-grid" width="48" height="48" patternUnits="userSpaceOnUse">
              <path d="M 48 0 L 0 0 0 48" fill="none" stroke="#CBD5E1" strokeWidth="1" />
            </pattern>
          </defs>
          <rect width="600" height="320" fill="url(#bhopal-grid)" />
          <path d="M 30 95 Q 190 120 340 165 T 570 215" fill="none" stroke="#93C5FD" strokeWidth="5" strokeLinecap="round" />
          <path d="M 140 20 Q 250 155 290 300" fill="none" stroke="#BFDBFE" strokeWidth="4" strokeLinecap="round" />
        </svg>

        {/* Map Top HUD */}
        <div className="relative z-10 flex items-center justify-between gap-2 px-3 py-2 bg-white/85 backdrop-blur-xs border-b border-light-outline-variant/70 text-[11px]">
          <span className="inline-flex items-center gap-1.5 font-bold text-light-primary">
            <MapPin className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Bhopal Spatial Coordinate View ({items.length} Active Pins)</span>
          </span>
          <span className="font-mono text-light-on-surface-variant tabular-nums">
            {BHOPAL_CITY_CENTER.lat.toFixed(4)}° N, {BHOPAL_CITY_CENTER.lng.toFixed(4)}° E
          </span>
        </div>

        {/* Clickable Geo-Plotted Pins */}
        <div className="relative flex-1 w-full">
          {items.map((item) => {
            const coords = toPercent(item.position);
            const isSel = item.id === activeItem?.id;
            const dotClass =
              item.tone === 'crimson'
                ? 'bg-[#BA1A1A] border-[#93000A] text-white'
                : item.tone === 'amber'
                ? 'bg-[#D97706] border-[#904D00] text-white'
                : item.tone === 'emerald'
                ? 'bg-[#006C49] border-[#005137] text-white'
                : 'bg-[#1E3A8A] border-[#0F172A] text-white';

            return (
              <button
                key={item.id}
                type="button"
                onClick={() => onSelectId(item.id)}
                style={{ left: coords.left, top: coords.top }}
                title={`${item.title} (${item.position.lat.toFixed(4)}, ${item.position.lng.toFixed(4)})`}
                aria-label={`Select map pin: ${item.title}`}
                className={`absolute -translate-x-1/2 -translate-y-1/2 inline-flex items-center gap-1 px-2 py-1 rounded-full border text-[11px] font-bold shadow-sm transition-transform ${dotClass} ${
                  isSel ? 'scale-115 ring-2 ring-white z-20' : 'hover:scale-105 z-10'
                }`}
              >
                <MapPin className="w-3 h-3 shrink-0" aria-hidden="true" />
                <span className="max-w-[95px] truncate">{item.title.split('—')[0].split(',')[0]}</span>
              </button>
            );
          })}
        </div>

        {/* Selected Pin Info Bar */}
        {activeItem && (
          <div className="relative z-10 px-3.5 py-2.5 bg-white/95 border-t border-light-outline-variant flex flex-wrap items-center justify-between gap-2 text-xs">
            <div className="min-w-0">
              <p className="font-bold text-light-on-surface truncate">{activeItem.title}</p>
              <p className="text-[11px] text-light-on-surface-variant truncate">{activeItem.subtitle}</p>
            </div>
            <span className="font-mono text-[11px] font-semibold text-light-primary whitespace-nowrap">
              {activeItem.meta}
            </span>
          </div>
        )}
      </div>
    );
  }

  return (
    <div
      className={`w-full ${heightClass} rounded-xl overflow-hidden border border-light-outline-variant`}
    >
      <APIProvider
        apiKey={apiKey}
        libraries={['marker']}
        language={language === 'hi' ? 'hi' : 'en'}
        region="IN"
      >
        <GoogleMapView
          mapId="DEMO_MAP_ID"
          defaultCenter={center}
          defaultZoom={12}
          gestureHandling="greedy"
          internalUsageAttributionIds={['gmp_mcp_codeassist_v1_aistudio']}
          style={{ width: '100%', height: '100%' }}
        >
          {items.map((item) => (
            <InteractiveAdvancedMarker
              key={item.id}
              item={item}
              isSelected={item.id === selectedId}
              onSelect={onSelectId}
            />
          ))}
        </GoogleMapView>
      </APIProvider>
    </div>
  );
}
