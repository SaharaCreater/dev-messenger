import React, { useState } from 'react';
import { ArrowLeft, ArrowRight, Plus, Trash2 } from 'lucide-react';
import type { Task, TaskPriority, TaskStatus, User } from '../types';

interface KanbanBoardProps {
  tasks: Task[];
  users: User[];
  onCreateTask?: (data: { title: string; priority: TaskPriority; assignee_id: number | null }) => Promise<void>;
  onDeleteTask: (taskId: number) => Promise<void>;
  onUpdateTask: (taskId: number, patch: Partial<Task>) => Promise<void>;
}

const COLUMNS: TaskStatus[] = ['To Do', 'In Progress', 'Done'];

const PRIORITY_STYLE: Record<TaskPriority, string> = {
  Low: 'bg-zinc-800 text-zinc-300 border-zinc-700',
  Medium: 'bg-amber-500/15 text-amber-300 border-amber-500/30',
  High: 'bg-rose-500/15 text-rose-300 border-rose-500/30',
};

export const KanbanBoard: React.FC<KanbanBoardProps> = ({
  tasks,
  users,
  onCreateTask,
  onUpdateTask,
  onDeleteTask,
}) => {
  const [deleteError, setDeleteError] = useState('');
  const deleteTask = async (task: Task) => {
    if (!window.confirm(`Удалить задачу «${task.title}»?`)) return;
    setDeleteError('');
    try {
      await onDeleteTask(task.id);
    } catch {
      setDeleteError('Не удалось удалить задачу');
    }
  };
  const [title, setTitle] = useState('');
  const [priority, setPriority] = useState<TaskPriority>('Medium');
  const [assigneeId, setAssigneeId] = useState<string>('');

  const handleAdd = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!onCreateTask || !title.trim()) return;
    await onCreateTask({
      title: title.trim(),
      priority,
      assignee_id: assigneeId ? Number(assigneeId) : null,
    });
    setTitle('');
  };

  const moveStatus = (task: Task, dir: -1 | 1) => {
    const idx = COLUMNS.indexOf(task.status);
    const next = COLUMNS[idx + dir];
    if (next) {
      onUpdateTask(task.id, { status: next });
    }
  };

  return (
    <div className="flex-1 flex flex-col h-full overflow-hidden p-4 gap-4 bg-zinc-950">
      {/* Быстрое добавление задачи */}
      {onCreateTask && <form onSubmit={handleAdd} className="flex flex-wrap items-center gap-2 bg-zinc-900 p-3 rounded-lg border border-zinc-800">
        <input
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          placeholder="Новая задача в этом канале..."
          className="flex-1 min-w-[200px] bg-zinc-950 border border-zinc-800 rounded px-3 py-1.5 text-sm text-zinc-100 focus:outline-none focus:border-indigo-500"
        />
        <select
          value={priority}
          onChange={(e) => setPriority(e.target.value as TaskPriority)}
          className="bg-zinc-950 border border-zinc-800 rounded px-2.5 py-1.5 text-xs text-zinc-300"
        >
          <option value="Low">Low</option>
          <option value="Medium">Medium</option>
          <option value="High">High</option>
        </select>
        <select
          value={assigneeId}
          onChange={(e) => setAssigneeId(e.target.value)}
          className="bg-zinc-950 border border-zinc-800 rounded px-2.5 py-1.5 text-xs text-zinc-300"
        >
          <option value="">Без исполнителя</option>
          {users.map((u) => (
            <option key={u.id} value={u.id}>
              @{u.username} ({u.role})
            </option>
          ))}
        </select>
        <button
          type="submit"
          className="px-3 py-1.5 rounded bg-indigo-600 hover:bg-indigo-500 text-xs font-medium text-white flex items-center gap-1 transition"
        >
          <Plus className="w-3.5 h-3.5" /> Добавить
        </button>
      </form>}

      {/* 3 колонки Канбана */}
      {deleteError && <p role="alert" className="text-xs text-rose-400">{deleteError}</p>}
      <div className="flex-1 grid grid-cols-1 md:grid-cols-3 gap-4 overflow-y-auto">
        {COLUMNS.map((col) => {
          const colTasks = tasks.filter((t) => t.status === col);
          return (
            <div key={col} className="bg-zinc-900/70 border border-zinc-800 rounded-xl p-3 flex flex-col gap-2.5">
              <div className="flex items-center justify-between px-1">
                <span className="text-xs font-semibold uppercase tracking-wider text-zinc-300">{col}</span>
                <span className="text-xs px-2 py-0.5 rounded-full bg-zinc-800 text-zinc-400">
                  {colTasks.length}
                </span>
              </div>

              <div className="space-y-2.5 overflow-y-auto flex-1">
                {colTasks.map((task) => {
                  const colIdx = COLUMNS.indexOf(task.status);
                  return (
                    <div
                      key={task.id}
                      className="bg-zinc-950 border border-zinc-800 rounded-lg p-3 space-y-2.5 hover:border-zinc-700 transition"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <p className="text-sm text-zinc-100 leading-snug break-words">{task.title}</p>
                        <span className={`text-[10px] px-1.5 py-0.5 rounded border shrink-0 ${PRIORITY_STYLE[task.priority]}`}>
                          {task.priority}
                        </span>
                      </div>

                      <div className="flex items-center justify-between pt-1 border-t border-zinc-900">
                        <span className="text-xs text-zinc-400">
                          {task.assignee ? `@${task.assignee.username}` : 'Не назначен'}
                        </span>

                        <div className="flex items-center gap-1">
                          <button
                            disabled={colIdx === 0}
                            onClick={() => moveStatus(task, -1)}
                            className="p-1 rounded bg-zinc-900 hover:bg-zinc-800 disabled:opacity-30 text-zinc-300"
                            title="Назад"
                          >
                            <ArrowLeft className="w-3.5 h-3.5" />
                          </button>
                          <button
                            disabled={colIdx === COLUMNS.length - 1}
                            onClick={() => moveStatus(task, 1)}
                            className="p-1 rounded bg-zinc-900 hover:bg-zinc-800 disabled:opacity-30 text-zinc-300"
                            title="Вперёд"
                          >
                            <ArrowRight className="w-3.5 h-3.5" />
                          </button>
                          <button type="button" onClick={() => deleteTask(task)}
                            title="Удалить задачу" aria-label="Удалить задачу"
                            className="p-1 rounded text-zinc-400 hover:text-rose-400">
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
};