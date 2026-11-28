"use client";

import { useState, useEffect, useRef } from "react";
import Link from "next/link";
import {
  Bell,
  CheckCheck,
  AlertTriangle,
  Receipt,
  UserPlus,
  Server,
  X,
  ExternalLink,
  RefreshCw,
} from "lucide-react";
import {
  getSystemNotificationsAction,
  SystemNotification,
} from "@/modules/notifications/actions/notification.actions";

export function NotificationsDropdown() {
  const [isOpen, setIsOpen] = useState(false);
  const [notifications, setNotifications] = useState<SystemNotification[]>([]);
  const [readIds, setReadIds] = useState<string[]>([]);
  const [loading, setLoading] = useState(false);
  const dropdownRef = useRef<HTMLDivElement>(null);

  // Carrega IDs lidos do localStorage
  useEffect(() => {
    try {
      const saved = localStorage.getItem("call_read_notifications");
      if (saved) {
        setReadIds(JSON.parse(saved));
      }
    } catch (e) {
      // Ignora erro de localStorage
    }
    loadNotifications();
  }, []);

  async function loadNotifications() {
    setLoading(true);
    try {
      const res = await getSystemNotificationsAction();
      if (res.success && res.notifications) {
        setNotifications(res.notifications);
      }
    } catch (err) {
      console.warn("Erro ao buscar notificações:", err);
    } finally {
      setLoading(false);
    }
  }

  // Fecha ao clicar fora ou pressionar ESC
  useEffect(() => {
    function handleClickOutside(event: MouseEvent) {
      if (dropdownRef.current && !dropdownRef.current.contains(event.target as Node)) {
        setIsOpen(false);
      }
    }
    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") {
        setIsOpen(false);
      }
    }
    if (isOpen) {
      document.addEventListener("mousedown", handleClickOutside);
      document.addEventListener("keydown", handleKeyDown);
    }
    return () => {
      document.removeEventListener("mousedown", handleClickOutside);
      document.removeEventListener("keydown", handleKeyDown);
    };
  }, [isOpen]);

  const unreadCount = notifications.filter((n) => !readIds.includes(n.id)).length;

  function markAllAsRead() {
    const allIds = notifications.map((n) => n.id);
    setReadIds(allIds);
    try {
      localStorage.setItem("call_read_notifications", JSON.stringify(allIds));
    } catch (e) {}
  }

  function markAsRead(id: string) {
    if (!readIds.includes(id)) {
      const updated = [...readIds, id];
      setReadIds(updated);
      try {
        localStorage.setItem("call_read_notifications", JSON.stringify(updated));
      } catch (e) {}
    }
  }

  return (
    <div className="relative" ref={dropdownRef}>
      {/* Botão de Sino de Notificação */}
      <button
        type="button"
        onClick={() => {
          setIsOpen(!isOpen);
          if (!isOpen) loadNotifications();
        }}
        aria-label="Notificações do sistema"
        aria-expanded={isOpen}
        className={`relative p-2.5 rounded-xl transition-colors min-h-[44px] min-w-[44px] flex items-center justify-center cursor-pointer ${
          isOpen
            ? "text-blue-600 bg-blue-50"
            : "text-slate-500 hover:text-slate-800 hover:bg-slate-100"
        }`}
      >
        <Bell className="h-5 w-5" />
        {unreadCount > 0 && (
          <span className="absolute top-2 right-2 flex items-center justify-center min-w-[18px] h-[18px] px-1 text-[10px] font-bold text-white bg-rose-500 rounded-full ring-2 ring-white animate-in zoom-in-50">
            {unreadCount > 9 ? "9+" : unreadCount}
          </span>
        )}
      </button>

      {/* Painel Suspenso de Notificações */}
      {isOpen && (
        <div className="absolute right-0 mt-2 w-80 sm:w-96 bg-white rounded-2xl shadow-2xl border border-slate-200 z-50 overflow-hidden animate-in fade-in zoom-in-95 duration-150">
          {/* Cabeçalho */}
          <div className="p-4 bg-slate-50/80 border-b border-slate-100 flex items-center justify-between">
            <div className="flex items-center gap-2">
              <span className="font-bold text-sm text-slate-900">Notificações</span>
              {unreadCount > 0 ? (
                <span className="px-2 py-0.5 text-[11px] font-bold bg-rose-100 text-rose-700 rounded-full">
                  {unreadCount} nova{unreadCount > 1 ? "s" : ""}
                </span>
              ) : (
                <span className="px-2 py-0.5 text-[11px] font-medium bg-emerald-100 text-emerald-700 rounded-full">
                  Em dia
                </span>
              )}
            </div>

            <div className="flex items-center gap-1">
              {unreadCount > 0 && (
                <button
                  type="button"
                  onClick={markAllAsRead}
                  className="text-[11px] text-blue-600 hover:text-blue-800 font-medium px-2 py-1 rounded hover:bg-blue-50 flex items-center gap-1 transition-colors cursor-pointer"
                  title="Marcar todas como lidas"
                >
                  <CheckCheck className="h-3.5 w-3.5" />
                  Lidas
                </button>
              )}
              <button
                type="button"
                onClick={() => loadNotifications()}
                className="p-1 rounded text-slate-400 hover:text-slate-600 hover:bg-slate-200/50 transition-colors cursor-pointer"
                title="Atualizar"
              >
                <RefreshCw className={`h-3.5 w-3.5 ${loading ? "animate-spin" : ""}`} />
              </button>
              <button
                type="button"
                onClick={() => setIsOpen(false)}
                className="p-1 rounded text-slate-400 hover:text-slate-600 hover:bg-slate-200/50 transition-colors cursor-pointer"
                title="Fechar"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
          </div>

          {/* Lista de Notificações */}
          <div className="max-h-[380px] overflow-y-auto divide-y divide-slate-100">
            {notifications.length === 0 ? (
              <div className="p-8 text-center text-slate-400">
                <Bell className="h-8 w-8 mx-auto mb-2 text-slate-300" />
                <p className="text-xs font-medium">Nenhuma notificação encontrada.</p>
              </div>
            ) : (
              notifications.map((item) => {
                const isRead = readIds.includes(item.id);

                return (
                  <div
                    key={item.id}
                    onClick={() => markAsRead(item.id)}
                    className={`p-3.5 hover:bg-slate-50 transition-colors flex items-start gap-3 cursor-pointer ${
                      isRead ? "opacity-75 bg-white" : "bg-blue-50/30"
                    }`}
                  >
                    {/* Ícone de Categoria */}
                    <div
                      className={`w-8 h-8 rounded-xl flex items-center justify-center shrink-0 mt-0.5 ${
                        item.type === "alert"
                          ? "bg-rose-100 text-rose-600"
                          : item.type === "warning"
                          ? "bg-amber-100 text-amber-600"
                          : item.type === "success"
                          ? "bg-emerald-100 text-emerald-600"
                          : "bg-blue-100 text-blue-600"
                      }`}
                    >
                      {item.category === "ENROLLMENT" ? (
                        <UserPlus className="h-4 w-4" />
                      ) : item.category === "OVERDUE" ? (
                        <AlertTriangle className="h-4 w-4" />
                      ) : item.category === "FINANCIAL" ? (
                        <Receipt className="h-4 w-4" />
                      ) : (
                        <Server className="h-4 w-4" />
                      )}
                    </div>

                    {/* Conteúdo */}
                    <div className="flex-1 min-w-0">
                      <div className="flex items-center justify-between gap-1">
                        <p className={`text-xs ${isRead ? "font-semibold text-slate-700" : "font-bold text-slate-900"}`}>
                          {item.title}
                        </p>
                        <span className="text-[10px] text-slate-400 shrink-0">
                          {item.timeAgo}
                        </span>
                      </div>
                      <p className="text-[11px] text-slate-500 line-clamp-2 mt-0.5 leading-relaxed">
                        {item.message}
                      </p>

                      {item.href && (
                        <Link
                          href={item.href}
                          onClick={() => {
                            markAsRead(item.id);
                            setIsOpen(false);
                          }}
                          className="inline-flex items-center gap-1 text-[11px] text-blue-600 hover:text-blue-800 font-semibold mt-1.5"
                        >
                          Ver detalhes
                          <ExternalLink className="h-3 w-3" />
                        </Link>
                      )}
                    </div>

                    {!isRead && (
                      <span className="w-2 h-2 rounded-full bg-blue-600 shrink-0 mt-1.5" />
                    )}
                  </div>
                );
              })
            )}
          </div>

          {/* Rodapé */}
          <div className="p-2.5 bg-slate-50 border-t border-slate-100 text-center">
            <Link
              href="/dashboard"
              onClick={() => setIsOpen(false)}
              className="text-xs font-semibold text-slate-600 hover:text-slate-900 transition-colors"
            >
              Ir para o Painel Geral
            </Link>
          </div>
        </div>
      )}
    </div>
  );
}
