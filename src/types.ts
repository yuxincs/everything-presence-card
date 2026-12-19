export type Point = [x: number, y: number];
export type PolygonFormat = "native" | "json";
export type ZoneType = "detection" | "exclusion";

export interface ZoneConfig {
  name: string;
  entity?: string;
  type?: ZoneType;
  format?: PolygonFormat;
  points?: Point[];
  max_vertices?: number;
}

export interface Bounds {
  x_min: number;
  x_max: number;
  y_min: number;
  y_max: number;
}

export interface Radar {
  x: number;
  y: number;
  heading: number;
  fov: number;
  range: number;
}

export interface RadarConfig extends Omit<Radar, "fov"> {
  fov: number | "auto";
  follow_installation_angle: boolean;
  angle_entity?: string;
  range_entity?: string;
}

export type Scale = 1 | 0.01 | 0.001;

export type TargetConfig = {
  name?: string;
  active?: string;
  scale?: Scale;
} & ({ x: string; y: string; distance?: never } | { distance: string; x?: never; y?: never });

export interface PresenceSignal {
  entity: string;
  name?: string;
}

export interface CardConfig {
  type?: string;
  title?: string;
  entity_prefix?: string;
  polygon_mode_entity?: string;
  entities?: string[];
  bounds?: Partial<Bounds>;
  radar?: Partial<RadarConfig>;
  zones?: ZoneConfig[];
  targets?: TargetConfig[] | null;
  presence_entities?: (string | PresenceSignal)[] | null;
}

export type Zone = ZoneConfig & { type: ZoneType };

export interface NormalizedConfig extends CardConfig {
  title: string;
  bounds: Bounds;
  radar: RadarConfig;
  zones: Zone[];
}

// Only the state attributes the card consumes are part of this contract.
export interface EntityState {
  state: string;
  attributes: {
    friendly_name?: string;
    unit_of_measurement?: string;
    min?: number;
    max?: number;
    step?: number;
    options?: string[];
    pattern?: string;
  };
}

export type ServiceCall =
  | ["number" | "input_number", "set_value", { entity_id: string; value: number }]
  | ["select" | "input_select", "select_option", { entity_id: string; option: string }]
  | ["switch" | "light", "turn_on" | "turn_off", { entity_id: string }]
  | ["button" | "input_button", "press", { entity_id: string }]
  | ["text" | "input_text", "set_value", { entity_id: string; value: string }];

export type States = Record<string, EntityState>;

export interface HomeAssistant {
  states: States;
  callService(...args: ServiceCall): void | Promise<unknown>;
}
