export type Point = [x: number, y: number];
export type PointSelection = { kind: "vertex" | "edge"; index: number };
export type PolygonFormat = "native" | "json";
export type ZoneType = "detection" | "exclusion" | "entry";

export interface CardConfig {
  type?: string;
  title?: string;
  device_id?: string;
  // Retained for existing dashboards and hosts without a device registry.
  entity_prefix?: string;
}

export interface Zone {
  slot: number;
  name: string;
  entity: string;
  type: ZoneType;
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

export interface DeviceEntry {
  name?: string | null;
  name_by_user?: string | null;
  model?: string | null;
  model_id?: string | null;
  manufacturer?: string | null;
  area_id?: string | null;
  disabled_by?: string | null;
}

export interface HomeAssistant {
  states: States;
  user?: { id: string };
  devices?: Record<string, DeviceEntry>;
  entities?: Record<string, { device_id?: string | null; name?: string | null }>;
  areas?: Record<string, { name: string }>;
  callService(...args: ServiceCall): void | Promise<unknown>;
  callWS?(
    message:
      | { type: "frontend/get_user_data"; key: string }
      | { type: "frontend/set_user_data"; key: string; value: string[] },
  ): Promise<unknown>;
}
