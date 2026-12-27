export type UserRole = 'owner' | 'admin' | 'member' | 'guest';

export interface UserProfile {
  id: string;
  email: string;
  fullName: string;
  avatarUrl: string;
  language: 'en' | 'hi' | 'es';
  theme: 'dark' | 'light';
  notificationsEnabled: boolean;
  emailVerified: boolean;
}

export interface HomeInfo {
  id: string;
  name: string;
  address: string;
  awayMode: boolean;
  electricityRatePerKwh: number;
  currency: string;
  role: UserRole;
}

export interface HomeMember {
  id: string;
  fullName: string;
  email: string;
  role: UserRole;
  addedAt: string;
}

export type RoomType =
  | 'living_room'
  | 'bedroom'
  | 'kitchen'
  | 'bathroom'
  | 'study_room'
  | 'custom';

export interface Room {
  id: string;
  homeId: string;
  name: string;
  roomType: RoomType;
  temperature: number;
  humidity: number;
  imageUrl?: string;
  devicesCount: number;
  activeDevicesCount: number;
}

export type DeviceType = 'light' | 'fan' | 'ac' | 'smart_plug';

export interface DeviceState {
  brightness?: number;
  color?: string;
  speed?: number;
  temperature?: number;
  mode?: 'cool' | 'eco' | 'dry' | 'fan' | 'auto';
  fanSpeed?: 'low' | 'medium' | 'high' | 'auto';
  voltage?: number;
  currentAmps?: number;
}

export interface Device {
  id: string;
  homeId: string;
  roomId: string;
  roomName?: string;
  name: string;
  deviceType: DeviceType;
  isOn: boolean;
  isOnline: boolean;
  isSimulated: boolean;
  mqttTopic: string;
  powerWatts: number;
  ratedWatts: number;
  state: DeviceState;
  lastSeen: string;
}

export type SensorType =
  | 'temperature'
  | 'humidity'
  | 'motion'
  | 'air_quality'
  | 'door_window';

export interface SensorReadingPoint {
  timestamp: string;
  value: number;
}

export interface Sensor {
  id: string;
  homeId: string;
  roomId: string;
  roomName: string;
  name: string;
  sensorType: SensorType;
  value: number;
  unit: string;
  statusText: string;
  isOnline: boolean;
  isSimulated: boolean;
  history: SensorReadingPoint[];
  updatedAt: string;
}

export type AutomationTriggerType = 'schedule' | 'sensor' | 'away_mode';

export interface AutomationRule {
  id: string;
  homeId: string;
  name: string;
  description: string;
  enabled: boolean;
  triggerType: AutomationTriggerType;
  triggerConfig: {
    time?: string;
    sensorType?: SensorType;
    operator?: '==' | '>=' | '<=';
    value?: number;
    away?: boolean;
  };
  actionConfig: {
    deviceId: string;
    deviceName?: string;
    command: Partial<{
      isOn: boolean;
      brightness: number;
      color: string;
      speed: number;
      temperature: number;
      mode: 'cool' | 'eco' | 'dry' | 'fan' | 'auto';
    }>;
  };
  lastTriggeredAt?: string;
  createdAt: string;
}

export interface EnergyReading {
  id: string;
  homeId: string;
  watts: number;
  kwh: number;
  isSimulated: boolean;
  recordedAt: string;
  label: string;
}

export interface NotificationItem {
  id: string;
  homeId: string;
  category: 'device' | 'security' | 'energy' | 'automation' | 'sensor' | 'system';
  severity: 'info' | 'warning' | 'critical';
  title: string;
  message: string;
  isRead: boolean;
  createdAt: string;
}

export interface ActivityLogItem {
  id: string;
  homeId: string;
  actor: string;
  action: string;
  details: string;
  isSimulated: boolean;
  createdAt: string;
}

export interface ChatToolCall {
  tool: string;
  args: Record<string, unknown>;
  result: Record<string, unknown>;
}

export interface PendingAIAction {
  actionId: string;
  summary: string;
  targets?: string[];
  type: 'control_device' | 'create_automation';
}

export interface ChatMessage {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  toolCalls?: ChatToolCall[];
  pendingConfirmation?: PendingAIAction | null;
  createdAt: string;
}

export interface DashboardData {
  simulationMode: boolean;
  geminiConfigured: boolean;
  mqttConfigured: boolean;
  home: HomeInfo;
  user: UserProfile;
  stats: {
    connectedDevices: number;
    activeDevices: number;
    offlineDevices: number;
    avgTemperature: number;
    avgHumidity: number;
    liveWatts: number;
    estimatedDailyKwh: number;
    unreadNotifications: number;
  };
  quickDevices: Device[];
  rooms: Room[];
  energySeries: { time: string; watts: number; isSimulated: boolean }[];
  recentActivities: ActivityLogItem[];
  activeAutomations: AutomationRule[];
  aiRecommendations: string[];
}

export interface EnergyAnalyticsData {
  isSimulated: boolean;
  liveWatts: number;
  dailyKwh: number;
  weeklyKwh: number;
  monthlyKwh: number;
  estimatedBill: number;
  currency: string;
  ratePerKwh: number;
  timeline: { time: string; watts: number; kwh: number; isSimulated: boolean }[];
  weeklyBreakdown: { day: string; kwh: number; isSimulated: boolean }[];
  applianceUsage: {
    id: string;
    name: string;
    roomName: string;
    deviceType: DeviceType;
    liveWatts: number;
    dailyKwh: number;
    isOn: boolean;
    isSimulated: boolean;
  }[];
  recommendations: string[];
}

export type AppPage =
  | 'dashboard'
  | 'rooms'
  | 'devices'
  | 'ai'
  | 'automations'
  | 'energy'
  | 'sensors'
  | 'notifications'
  | 'settings';
