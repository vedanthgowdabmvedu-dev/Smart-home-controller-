import React, { useCallback, useEffect, useState } from 'react';
import { Check, Pencil, Plus, Trash2, X } from 'lucide-react';
import type { Device, Room, RoomType } from '../types';
import { useAuth } from '../context/AuthContext';
import { ApiError, apiRequest } from '../services/api';
import { DeviceCard } from '../components/DeviceCard';

export function RoomsPage() {
  const { liveRevision } = useAuth();
  const [rooms, setRooms] = useState<Room[]>([]);
  const [devices, setDevices] = useState<Device[]>([]);
  const [selectedRoomId, setSelectedRoomId] = useState<string>('');
  const [newName, setNewName] = useState('');
  const [newType, setNewType] = useState<RoomType>('custom');
  const [editingRoomId, setEditingRoomId] = useState<string | null>(null);
  const [editName, setEditName] = useState('');
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [error, setError] = useState('');

  const loadData = useCallback(async () => {
    try {
      const [roomRes, devRes] = await Promise.all([
        apiRequest<Room[]>('/api/rooms'),
        apiRequest<Device[]>('/api/devices'),
      ]);
      setRooms(roomRes);
      setDevices(devRes);
      setSelectedRoomId((prev) =>
        prev && roomRes.some((r) => r.id === prev) ? prev : roomRes[0]?.id ?? ''
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load rooms.');
    }
  }, []);

  useEffect(() => {
    loadData();
  }, [loadData, liveRevision]);

  const handleAddRoom = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newName.trim()) {
      setError('Please enter a room name.');
      return;
    }
    setError('');
    try {
      const created = await apiRequest<Room>('/api/rooms', {
        method: 'POST',
        body: JSON.stringify({ name: newName.trim(), roomType: newType }),
      });
      setNewName('');
      setSelectedRoomId(created.id);
      await loadData();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Could not add room.');
    }
  };

  const handleSaveRename = async (roomId: string) => {
    if (!editName.trim()) return;
    setError('');
    try {
      await apiRequest(`/api/rooms/${roomId}`, {
        method: 'PUT',
        body: JSON.stringify({ name: editName.trim() }),
      });
      setEditingRoomId(null);
      await loadData();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Could not rename room.');
    }
  };

  const handleDeleteRoom = async (roomId: string) => {
    setError('');
    try {
      await apiRequest(`/api/rooms/${roomId}`, { method: 'DELETE' });
      setConfirmDeleteId(null);
      await loadData();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Could not delete room.');
    }
  };

  const selectedRoom = rooms.find((r) => r.id === selectedRoomId);
  const roomDevices = devices.filter((d) => d.roomId === selectedRoomId);

  return (
    <div className="space-y-8">
      <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl sm:text-3xl font-semibold tracking-tight">
            Rooms Management
          </h1>
          <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
            Select a zone to adjust climate, lighting, fans, and smart plugs.
          </p>
        </div>

        <form onSubmit={handleAddRoom} className="flex flex-wrap items-center gap-2">
          <input
            type="text"
            aria-label="New room name"
            value={newName}
            onChange={(e) => setNewName(e.target.value)}
            placeholder="Custom room name"
            className="px-3.5 py-2 rounded-xl bg-white dark:bg-[#0E1526] border border-slate-200 dark:border-white/10 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500"
          />
          <select
            aria-label="New room type"
            value={newType}
            onChange={(e) => setNewType(e.target.value as RoomType)}
            className="px-3 py-2 rounded-xl bg-white dark:bg-[#0E1526] border border-slate-200 dark:border-white/10 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500"
          >
            <option value="living_room">Living Room</option>
            <option value="bedroom">Bedroom</option>
            <option value="kitchen">Kitchen</option>
            <option value="bathroom">Bathroom</option>
            <option value="study_room">Study Room</option>
            <option value="custom">Custom Room</option>
          </select>
          <button
            type="submit"
            className="px-4 py-2 rounded-xl accent-gradient text-white text-sm font-semibold flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            <span>Add Room</span>
          </button>
        </form>
      </div>

      {error && (
        <div
          role="alert"
          className="px-4 py-3 rounded-xl bg-rose-500/10 border border-rose-500/25 text-xs text-rose-600 dark:text-rose-300"
        >
          {error}
        </div>
      )}

      {/* Room Cards Grid */}
      <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-5">
        {rooms.map((room) => {
          const isSelected = room.id === selectedRoomId;
          const isEditing = editingRoomId === room.id;
          const isConfirmingDelete = confirmDeleteId === room.id;

          return (
            <div
              key={room.id}
              className={`group rounded-2xl overflow-hidden glass-surface transition-all ${
                isSelected ? 'ring-2 ring-indigo-500' : ''
              }`}
            >
              <button
                type="button"
                onClick={() => setSelectedRoomId(room.id)}
                className="relative w-full h-44 block text-left cursor-pointer"
              >
                {room.imageUrl ? (
                  <img
                    src={room.imageUrl}
                    alt={`${room.name} interior view`}
                    referrerPolicy="no-referrer"
                    className="absolute inset-0 w-full h-full object-cover transition-transform duration-300 group-hover:scale-105"
                  />
                ) : (
                  <div className="absolute inset-0 bg-[radial-gradient(ellipse_at_top_right,_#4F46E5_0%,_#1E293B_48%,_#090E1C_100%)]" />
                )}
                <div className="absolute inset-0 bg-gradient-to-t from-black/80 via-black/25 to-transparent" />
                <div className="relative z-10 h-full p-4 flex flex-col justify-end text-white">
                  <p className="font-display text-lg font-semibold leading-tight">{room.name}</p>
                  <p className="mt-1 text-xs text-slate-200/90 tabular-nums">
                    {room.temperature}°C · {room.humidity}% humidity · {room.activeDevicesCount}/
                    {room.devicesCount} active
                  </p>
                </div>
              </button>

              <div className="p-3.5 flex items-center justify-between gap-2">
                {isEditing ? (
                  <div className="flex items-center gap-1.5 flex-1">
                    <input
                      type="text"
                      aria-label="Edit room name"
                      value={editName}
                      onChange={(e) => setEditName(e.target.value)}
                      className="flex-1 px-2.5 py-1.5 rounded-lg bg-slate-100 dark:bg-[#131C33] border border-slate-300 dark:border-white/10 text-xs"
                    />
                    <button
                      type="button"
                      aria-label="Save room name"
                      onClick={() => handleSaveRename(room.id)}
                      className="p-1.5 rounded-lg bg-emerald-500/15 text-emerald-600 dark:text-emerald-300 cursor-pointer"
                    >
                      <Check className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      aria-label="Cancel rename"
                      onClick={() => setEditingRoomId(null)}
                      className="p-1.5 rounded-lg text-slate-500 hover:bg-slate-200/60 dark:hover:bg-white/10 cursor-pointer"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  </div>
                ) : isConfirmingDelete ? (
                  <div className="flex items-center justify-between gap-2 w-full text-xs">
                    <span className="text-rose-600 dark:text-rose-400 font-medium">
                      Delete {room.name}?
                    </span>
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => handleDeleteRoom(room.id)}
                        className="px-2.5 py-1 rounded-lg bg-rose-600 text-white font-medium cursor-pointer"
                      >
                        Delete
                      </button>
                      <button
                        type="button"
                        onClick={() => setConfirmDeleteId(null)}
                        className="px-2.5 py-1 rounded-lg bg-slate-200 dark:bg-white/10 cursor-pointer"
                      >
                        Cancel
                      </button>
                    </div>
                  </div>
                ) : (
                  <>
                    <button
                      type="button"
                      onClick={() => setSelectedRoomId(room.id)}
                      className="text-xs font-medium text-indigo-600 dark:text-blue-400 hover:underline cursor-pointer"
                    >
                      {isSelected ? 'Viewing devices' : 'Inspect room'}
                    </button>
                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        aria-label={`Rename ${room.name}`}
                        onClick={() => {
                          setEditingRoomId(room.id);
                          setEditName(room.name);
                          setConfirmDeleteId(null);
                        }}
                        className="p-1.5 rounded-lg text-slate-500 hover:text-slate-900 dark:hover:text-white hover:bg-slate-200/60 dark:hover:bg-white/10 cursor-pointer"
                      >
                        <Pencil className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        aria-label={`Delete ${room.name}`}
                        onClick={() => {
                          setConfirmDeleteId(room.id);
                          setEditingRoomId(null);
                        }}
                        className="p-1.5 rounded-lg text-slate-500 hover:text-rose-500 hover:bg-rose-500/10 cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </>
                )}
              </div>
            </div>
          );
        })}
      </div>

      {/* Selected Room Devices */}
      {selectedRoom && (
        <section className="space-y-4">
          <div className="flex items-baseline justify-between gap-2">
            <h2 className="font-display text-lg font-semibold">
              Devices in {selectedRoom.name}
            </h2>
            <span className="text-xs text-slate-500 dark:text-slate-400 tabular-nums">
              {roomDevices.length} connected · {roomDevices.filter((d) => d.isOn).length} active
            </span>
          </div>

          {roomDevices.length === 0 ? (
            <div className="glass-surface rounded-2xl p-8 text-center text-sm text-slate-500 dark:text-slate-400">
              No devices are assigned to {selectedRoom.name} yet. Add one from the Devices view.
            </div>
          ) : (
            <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-4">
              {roomDevices.map((d) => (
                <DeviceCard
                  key={d.id}
                  device={d}
                  onUpdated={(updated) => {
                    setDevices((prev) => prev.map((x) => (x.id === updated.id ? updated : x)));
                    loadData();
                  }}
                />
              ))}
            </div>
          )}
        </section>
      )}
    </div>
  );
}
