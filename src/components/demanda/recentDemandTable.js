"use client";

import React, { useState } from "react";
import Link from "next/link";
import {
  ExternalLink,
  Clock,
  Loader2,
  Trash2,
  MessageCircle,
  Archive,
  ClipboardList,
  ArrowRight,
  FileText,
  Edit,
  CheckCircle2,
  UserCheck,
} from "lucide-react";
import { supabase } from "@/lib/supabaseClient";
import { useQueryClient } from "@tanstack/react-query";
import { useAuth } from "@/lib/authContext";
import { toast } from "sonner";
import ObservationModal from "../demanda/observationModal";
import ChatModal from "../demanda/chatModal";
import { useUnreadChat } from "../../hooks/useUnreadChat";
import { useArchiveTask } from "../../hooks/useArchiveTask";

export default function DemandasRecentesTable({ demandas, isAdmin, onEdit }) {
  const queryClient = useQueryClient();
  const { user } = useAuth();
  const [updatingId, setUpdatingId] = useState(null);
  const [deletingId, setDeletingId] = useState(null);

  const [obsModalOpen, setObsModalOpen] = useState(false);
  const [selectedTaskForObs, setSelectedTaskForObs] = useState(null);

  const [chatModalOpen, setChatModalOpen] = useState(false);
  const [selectedTaskForChat, setSelectedTaskForChat] = useState(null);

  const { unreadMap, markAsRead } = useUnreadChat(demandas);
  const { archiveTask } = useArchiveTask();

  const STATUS_OPTIONS = [
    { value: "nao_iniciado", label: "Não Iniciada", color: "bg-slate-100 text-slate-600" },
    { value: "pendente", label: "Pendente", color: "bg-amber-100 text-amber-700" },
    { value: "em_andamento", label: "Em Andamento", color: "bg-blue-100 text-[#004785]" },
    { value: "concluida", label: "Concluída", color: "bg-emerald-100 text-emerald-700" },
    { value: "atrasada", label: "Atrasada", color: "bg-red-100 text-red-600" },
  ];

  const canManageTask = (task) => Boolean(isAdmin && user?.id && task.admin_id === user.id);

  const getInitials = (name) => {
    if (!name) return "??";
    const names = name.trim().split(" ");
    if (names.length >= 2) {
      return `${names[0][0]}${names[names.length - 1][0]}`.toUpperCase();
    }
    return name.substring(0, 2).toUpperCase();
  };

  async function logAction(taskId, field, oldVal, newVal, description) {
    try {
      await supabase.from("task_history").insert([
        {
          task_id: taskId,
          user_id: user?.id,
          user_name: user?.full_name || "Usuário",
          user_role: user?.role || "employee",
          field_changed: field,
          old_value: oldVal,
          new_value: newVal,
          description: description,
        },
      ]);
    } catch (err) {
      console.error("Erro ao gravar log:", err);
    }
  }

  function openObservationModal(task) {
    setSelectedTaskForObs(task);
    setObsModalOpen(true);
  }

  function openChatModal(task) {
    setSelectedTaskForChat(task);
    setChatModalOpen(true);
  }

  async function handleQuickComplete(task, isFinalizado) {
    if (!canManageTask(task)) {
      toast.error("Apenas o administrador que atribuiu esta demanda pode finalizá-la.");
      return;
    }

    setUpdatingId(task.id);
    try {
      const novoEstado = !isFinalizado;

      const { error } = await supabase
        .from("tasks")
        .update({ is_finalizado: novoEstado })
        .eq("id", task.id);

      if (error) throw error;

      toast.success(novoEstado ? "Demanda finalizada!" : "Demanda reaberta!");
      queryClient.invalidateQueries(["demandas"]);
    } catch (error) {
      toast.error("Erro: " + error.message);
    } finally {
      setUpdatingId(null);
    }
  }

  async function handleStatusChange(task, newStatus) {
    const isAssignee = task.funcionario_id === user?.id;
    const isCreatorAdmin = canManageTask(task);

    if (!isAssignee && !isCreatorAdmin) {
      toast.error("Apenas o responsável ou quem atribuiu a demanda pode alterar o status.");
      return;
    }

    setUpdatingId(task.id);
    try {
      const { data: currentTask } = await supabase
        .from("tasks")
        .select("status")
        .eq("id", task.id)
        .single();

      if (!currentTask) throw new Error("Tarefa não encontrada.");

      const updateData = { status: newStatus };

      if (newStatus === "concluida") {
        updateData.completed_at = new Date().toISOString();
      } else if (currentTask.status === "concluida") {
        updateData.completed_at = null;
      }

      const { error } = await supabase
        .from("tasks")
        .update(updateData)
        .eq("id", task.id);
      if (error) throw error;

      if (currentTask.status !== newStatus) {
        await logAction(
          task.id,
          "status",
          currentTask.status,
          newStatus,
          `Status alterado de "${currentTask.status}" para "${newStatus}"`
        );
      }

      toast.success("Status atualizado!");
      queryClient.invalidateQueries(["demandas"]);

      if (newStatus === "concluida") {
        const taskCompleta = demandas.find((d) => d.id === task.id);
        if (taskCompleta) {
          setSelectedTaskForObs(taskCompleta);
          setObsModalOpen(true);
        }
      }
    } catch (error) {
      toast.error("Erro: " + error.message);
    } finally {
      setUpdatingId(null);
    }
  }

  async function handleDelete(task) {
    if (!canManageTask(task)) {
      toast.error("Apenas o administrador que atribuiu esta demanda pode excluí-la.");
      return;
    }

    const confirmar = window.confirm(
      `Tem certeza que deseja EXCLUIR a demanda "${task.descricao}"?\n\nEsta ação não pode ser desfeita.`
    );
    if (!confirmar) return;

    try {
      setDeletingId(task.id);
      const { error } = await supabase.from("tasks").delete().eq("id", task.id);

      if (error) throw error;

      await logAction(task.id, "delete", task.descricao, "EXCLUÍDO", "Demanda excluída do sistema");

      toast.success("Demanda excluída com sucesso!");
      queryClient.invalidateQueries(["demandas"]);
      queryClient.invalidateQueries(["equipe"]);
    } catch (error) {
      toast.error("Erro ao deletar: " + error.message);
    } finally {
      setDeletingId(null);
    }
  }

  return (
    <section className="bg-white rounded-xl shadow-sm border border-slate-200 overflow-hidden w-full col-span-full">
      <div className="flex items-center justify-between p-5 border-b border-slate-100">
        <div className="flex items-center gap-2">
          <ClipboardList className="w-5 h-5 text-[#004785]" />
          <h2 className="text-lg font-bold text-[#004785]">Demandas Recentes</h2>
        </div>
        <Link
          href="/home"
          className="text-sm font-semibold text-blue-600 hover:text-blue-800 hover:underline flex items-center gap-1 transition-colors"
        >
          Ver todas <ArrowRight className="w-4 h-4" />
        </Link>
      </div>

      <div className="overflow-x-auto w-full">
        <table className="w-full text-sm text-left">
          <thead className="bg-white text-slate-500 uppercase text-[10px] font-bold tracking-wider">
            <tr className="border-b border-slate-100">
              <th className="px-3 py-3">Funcionário</th>
              <th className="px-3 py-3">Demanda / Produto</th>
              <th className="px-3 py-3">Processo</th>
              <th className="px-3 py-3">Convênio</th>
              <th className="px-3 py-3">Início / Término</th>
              <th className="px-3 py-3">Carga Horária</th>
              <th className="px-3 py-3">Status</th>
              <th className="px-3 py-3 text-right">Ações</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {demandas.length === 0 ? (
              <tr>
                <td colSpan="8" className="px-3 py-20 text-center text-slate-500">
                  Nenhuma demanda encontrada.
                </td>
              </tr>
            ) : (
              demandas.map((item) => {
                const ownedByMe = isAdmin && item.admin_id === user?.id;
                const canChangeStatus = item.funcionario_id === user?.id || ownedByMe;

                return (
                  <tr key={item.id} className="hover:bg-slate-50/50 transition-colors group">
                    <td className="px-3 py-3">
                      <div className="flex items-center gap-2">
                        <div className="w-8 h-8 rounded-full bg-[#004785] text-white flex items-center justify-center text-xs font-bold shrink-0">
                          {getInitials(item.funcionario_nome)}
                        </div>
                        <div className="flex flex-col">
                          <span className="font-medium text-slate-700 text-xs">{item.funcionario_nome}</span>
                          {ownedByMe && (
                            <span className="inline-flex items-center gap-1 text-[10px] font-bold text-emerald-700 bg-emerald-50 px-1.5 py-0.5 rounded w-fit mt-0.5">
                              <UserCheck className="w-2.5 h-2.5" /> Atribuído por você
                            </span>
                          )}
                        </div>
                      </div>
                    </td>

                    <td className="px-3 py-3">
                      <div className="flex flex-col gap-0.5">
                        <p className="font-semibold text-xs text-[#004785] line-clamp-2" title={item.descricao}>
                          {item.descricao}
                        </p>
                        <p className="text-[10px] text-slate-500">{item.produto}</p>
                      </div>
                    </td>

                    <td className="px-3 py-3 whitespace-nowrap">
                      {item.processo && item.processo.length >= 4 && item.processo !== "0000000" ? (
                        <button
                          onClick={() => {
                            navigator.clipboard.writeText(item.processo);
                            toast.success("Número do processo copiado!");
                          }}
                          className="flex items-center gap-1 text-[#004785] hover:underline text-xs font-medium transition-all"
                        >
                          {item.processo} <ExternalLink className="w-3 h-3" />
                        </button>
                      ) : (
                        <span className="text-slate-400 text-xs">-</span>
                      )}
                    </td>

                    <td className="px-3 py-3 text-xs text-slate-600 whitespace-nowrap">
                      {item.convenio ? `${item.convenio} ${item.conv_year ? `| ${item.conv_year}` : ""}` : "-"}
                    </td>

                    <td className="px-3 py-3">
                      <div className="flex flex-col gap-1 text-[11px] text-slate-600">
                        <p>
                          <span className="font-bold text-[#004785]">Início:</span> {item.start_date || "-"}
                        </p>
                        <p>
                          <span className="font-bold text-[#004785]">Término:</span> {item.expected_date || "-"}
                        </p>
                      </div>
                    </td>

                    <td className="px-3 py-3 whitespace-nowrap">
                      <div className="flex items-center gap-1.5 text-slate-600">
                        <Clock className="w-3.5 h-3.5 text-slate-400" />
                        <span className="text-xs font-medium">
                          {item.expected_time !== null &&
                          item.expected_time !== undefined &&
                          item.expected_time !== ""
                            ? `${item.expected_time}h`
                            : "-"}
                        </span>
                      </div>
                    </td>

                    <td className="px-3 py-3 whitespace-nowrap">
                      <div className="relative">
                        {updatingId === item.id && (
                          <div className="absolute inset-0 bg-white/50 flex items-center justify-center z-10">
                            <Loader2 className="w-3 h-3 animate-spin text-[#004785]" />
                          </div>
                        )}
                        <select
                          value={item.status}
                          onChange={(e) => handleStatusChange(item, e.target.value)}
                          disabled={updatingId === item.id || !canChangeStatus}
                          className={`px-2 py-1 rounded-full text-[9px] font-bold uppercase tracking-wide outline-none appearance-none border-none text-center ${
                            canChangeStatus ? "cursor-pointer" : "cursor-not-allowed opacity-75"
                          } ${
                            STATUS_OPTIONS.find((opt) => opt.value === item.status)?.color || "bg-slate-100"
                          }`}
                        >
                          {STATUS_OPTIONS.map((opt) => (
                            <option key={opt.value} value={opt.value}>
                              {opt.label}
                            </option>
                          ))}
                        </select>
                      </div>
                    </td>

                    <td className="px-3 py-3">
                      <div className="flex items-center justify-end gap-1">
                        <button
                          onClick={() => {
                            openChatModal(item);
                            markAsRead(item.id);
                          }}
                          title="Chat da demanda"
                          className="relative w-7 h-7 rounded bg-blue-50 text-blue-500 hover:bg-blue-100 hover:text-blue-700 flex items-center justify-center transition-colors"
                        >
                          <MessageCircle className="w-3.5 h-3.5" />
                          {unreadMap[item.id] > 0 && (
                            <span className="absolute -top-1.5 -right-1.5 flex h-3.5 w-3.5 items-center justify-center rounded-full bg-red-500 text-[8px] font-bold text-white shadow-sm animate-pulse">
                              {unreadMap[item.id]}
                            </span>
                          )}
                        </button>

                        {!isAdmin && (
                          <button
                            onClick={() => openObservationModal(item)}
                            title="Observações"
                            className="w-7 h-7 rounded bg-blue-50 text-blue-500 hover:bg-blue-100 hover:text-blue-700 flex items-center justify-center transition-colors"
                          >
                            <FileText className="w-3.5 h-3.5" />
                          </button>
                        )}

                        {ownedByMe && (
                          <>
                            <button
                              onClick={() => onEdit(item)}
                              title="Editar demanda"
                              className="w-7 h-7 rounded bg-blue-50 text-blue-500 hover:bg-blue-100 hover:text-blue-700 flex items-center justify-center transition-colors"
                            >
                              <Edit className="w-3.5 h-3.5" />
                            </button>

                            <button
                              onClick={() => handleQuickComplete(item, item.is_finalizado)}
                              disabled={updatingId === item.id}
                              title={item.is_finalizado ? "Reabrir demanda" : "Finalizar demanda"}
                              className={`w-7 h-7 rounded flex items-center justify-center transition-colors ${
                                item.is_finalizado
                                  ? "bg-emerald-50 text-emerald-500 hover:bg-emerald-100 hover:text-emerald-700"
                                  : "bg-slate-50 text-slate-400 hover:bg-slate-100 hover:text-slate-600"
                              }`}
                            >
                              <CheckCircle2 className="w-3.5 h-3.5" />
                            </button>

                            <button
                              onClick={() => {
                                if (
                                  window.confirm(
                                    `Arquivar a demanda "${item.descricao}"?\n\nA demanda sumirá da tela principal, mas pode ser restaurada depois em "Arquivadas".`
                                  )
                                ) {
                                  archiveTask(item.id);
                                }
                              }}
                              title="Arquivar demanda"
                              className="w-7 h-7 rounded bg-amber-50 text-amber-500 hover:bg-amber-100 hover:text-amber-700 flex items-center justify-center transition-colors"
                            >
                              <Archive className="w-3.5 h-3.5" />
                            </button>

                            <button
                              disabled={deletingId === item.id}
                              onClick={() => handleDelete(item)}
                              title="Excluir demanda"
                              className="w-7 h-7 rounded bg-red-50 text-red-500 hover:bg-red-100 hover:text-red-700 flex items-center justify-center transition-colors"
                            >
                              {deletingId === item.id ? (
                                <Loader2 className="w-3.5 h-3.5 animate-spin" />
                              ) : (
                                <Trash2 className="w-3.5 h-3.5" />
                              )}
                            </button>
                          </>
                        )}
                      </div>
                    </td>
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>

      <ObservationModal
        taskId={selectedTaskForObs?.id}
        taskDescricao={selectedTaskForObs?.descricao}
        isOpen={obsModalOpen}
        onClose={() => setObsModalOpen(false)}
      />

      <ChatModal
        taskId={selectedTaskForChat?.id}
        taskDescricao={selectedTaskForChat?.descricao}
        isOpen={chatModalOpen}
        onClose={() => setChatModalOpen(false)}
      />
    </section>
  );
}