"use client";
import React, { useState, useMemo } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/lib/supabaseClient";
import { useAuth } from "@/lib/authContext";
import { Card, CardContent } from "@/components/ui/card";
import {
  Users, CheckCircle2, Calendar, MessageCircle, Search,
  ArrowLeft, AlertTriangle, FileText, PieChart,
  ClipboardList, Filter, Edit, Archive, Trash2, Loader2,
  MessageSquare, UserCheck
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { toast } from "sonner";
import ChatModal from "../../components/demanda/chatModal";
import ObservationModal from "../../components/demanda/observationModal";
import NovaDemandaDialog from "../../components/demanda/newDemandDialog";
import { useUnreadChat } from "../../hooks/useUnreadChat";
import { useArchiveTask } from "../../hooks/useArchiveTask";

const STATUS_OPTIONS = [
  { value: "nao_iniciado", label: "Não Iniciada", color: "bg-slate-100 text-slate-600" },
  { value: "pendente", label: "Pendente", color: "bg-amber-100 text-amber-700" },
  { value: "em_andamento", label: "Em Andamento", color: "bg-blue-100 text-[#004785]" },
  { value: "concluida", label: "Concluída", color: "bg-emerald-100 text-emerald-700" },
  { value: "atrasada", label: "Atrasada", color: "bg-red-100 text-red-600" },
];

export default function HomeEquipe() {
  const queryClient = useQueryClient();
  const { user } = useAuth();
  const isAdmin = user?.role === "admin";

  const [selectedEmployee, setSelectedEmployee] = useState(null);
  const [chatModalOpen, setChatModalOpen] = useState(false);
  const [selectedTaskForChat, setSelectedTaskForChat] = useState(null);

  const [obsModalOpen, setObsModalOpen] = useState(false);
  const [selectedTaskForObs, setSelectedTaskForObs] = useState(null);

  const [taskToEdit, setTaskToEdit] = useState(null);
  const [updatingId, setUpdatingId] = useState(null);
  const [deletingId, setDeletingId] = useState(null);

  const [searchTerm, setSearchTerm] = useState("");
  const [taskSearchTerm, setTaskSearchTerm] = useState("");

  const { archiveTask } = useArchiveTask();

  const { data: equipe = [], isLoading: loadingEquipe } = useQuery({
    queryKey: ["equipe_list"],
    queryFn: async () => {
      const { data } = await supabase
        .from("profiles")
        .select("*")
        .order("full_name", { ascending: true });
      return data || [];
    },
  });

  const { data: allTasks = [] } = useQuery({
    queryKey: ["all_team_tasks_stats"],
    queryFn: async () => {
      const { data } = await supabase
        .from("tasks")
        .select("funcionario_id, status")
        .eq("archived", false);
      return data || [];
    },
  });

  const { data: tasks = [], isLoading: loadingTasks } = useQuery({
    queryKey: ["tasks_member", selectedEmployee?.id],
    queryFn: async () => {
      if (!selectedEmployee) return [];
      const { data } = await supabase
        .from("tasks")
        .select("*, profiles:admin_id(full_name), completed_at")
        .eq("funcionario_id", selectedEmployee.id)
        .eq("archived", false)
        .order("created_at", { ascending: false });
      return data || [];
    },
    enabled: !!selectedEmployee,
  });

  const { unreadMap, markAsRead } = useUnreadChat(tasks);

  const canManageTask = (task) => Boolean(isAdmin && user?.id && task.admin_id === user.id);

  const refreshMemberTasks = () => {
    queryClient.invalidateQueries(["tasks_member", selectedEmployee?.id]);
    queryClient.invalidateQueries(["all_team_tasks_stats"]);
    queryClient.invalidateQueries(["demandas"]);
  };

  const getInitials = (name) => {
    if (!name) return "??";
    const names = name.trim().split(" ");
    if (names.length >= 2) return `${names[0][0]}${names[names.length - 1][0]}`.toUpperCase();
    return name.substring(0, 2).toUpperCase();
  };

  async function logAction(taskId, field, oldVal, newVal, description) {
    try {
      await supabase.from("task_history").insert([{
        task_id: taskId,
        user_id: user?.id,
        user_name: user?.full_name || "Usuário",
        user_role: user?.role || "employee",
        field_changed: field,
        old_value: oldVal,
        new_value: newVal,
        description,
      }]);
    } catch (err) {
      console.error("Erro ao gravar log:", err);
    }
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
      refreshMemberTasks();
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
      refreshMemberTasks();

      if (newStatus === "concluida") {
        const taskCompleta = tasks.find((d) => d.id === task.id);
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

  async function handleArchive(task) {
    if (!canManageTask(task)) {
      toast.error("Apenas o administrador que atribuiu esta demanda pode arquivá-la.");
      return;
    }

    const confirmar = window.confirm(
      `Arquivar a demanda "${task.descricao}"?\n\nA demanda sumirá da tela principal, mas pode ser restaurada depois em "Arquivadas".`
    );
    if (!confirmar) return;

    await archiveTask(task.id);
    refreshMemberTasks();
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
      refreshMemberTasks();
    } catch (error) {
      toast.error("Erro ao deletar: " + error.message);
    } finally {
      setDeletingId(null);
    }
  }

  const getStats = (employeeId) => {
    const empTasks = allTasks.filter((t) => t.funcionario_id === employeeId);
    return {
      em_andamento: empTasks.filter((t) => t.status === "em_andamento").length,
      atrasadas: empTasks.filter((t) => t.status === "atrasada").length,
      concluidas: empTasks.filter((t) => t.status === "concluida").length,
    };
  };

  const globalStats = useMemo(() => {
    return {
      em_andamento: allTasks.filter((t) => t.status === "em_andamento").length,
      atrasadas: allTasks.filter((t) => t.status === "atrasada").length,
      concluidas: allTasks.filter((t) => t.status === "concluida").length,
    };
  }, [allTasks]);

  const filteredEquipe = equipe.filter((emp) =>
    emp.full_name.toLowerCase().includes(searchTerm.toLowerCase())
  );

  const filteredTasks = tasks.filter(
    (task) =>
      task.descricao.toLowerCase().includes(taskSearchTerm.toLowerCase()) ||
      (task.processo && task.processo.toLowerCase().includes(taskSearchTerm.toLowerCase())) ||
      (task.convenio && task.convenio.toLowerCase().includes(taskSearchTerm.toLowerCase()))
  );

  if (loadingEquipe) {
    return <div className="flex justify-center items-center h-screen text-slate-500">Carregando equipe...</div>;
  }

  if (selectedEmployee) {
    const empStats = {
      em_andamento: tasks.filter((t) => t.status === "em_andamento").length,
      atrasadas: tasks.filter((t) => t.status === "atrasada").length,
      concluidas: tasks.filter((t) => t.status === "concluida").length,
      total: tasks.length,
    };

    return (
      <div className="min-h-screen bg-[#f8fafc] text-slate-900 font-sans p-4 lg:p-8 transition-colors duration-300 animate-in fade-in">
        <div className="max-w-[1600px] mx-auto space-y-6">
          <div className="flex items-center justify-between gap-4">
            <button
              onClick={() => setSelectedEmployee(null)}
              className="flex items-center gap-2 text-[#004785] font-semibold text-sm hover:underline"
            >
              <ArrowLeft className="w-4 h-4" /> Voltar para o painel da equipe
            </button>

            {isAdmin && (
              <NovaDemandaDialog
                taskToEdit={taskToEdit}
                setTaskToEdit={(val) => {
                  setTaskToEdit(val);
                  if (val === null) refreshMemberTasks();
                }}
              />
            )}
          </div>

          <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-6">
            <div className="flex items-center gap-4">
              <div className="w-16 h-16 rounded-full bg-blue-100 text-[#004785] flex items-center justify-center text-xl font-black border-2 border-white shadow-sm">
                {selectedEmployee.avatar_url ? (
                  <img src={selectedEmployee.avatar_url} className="w-full h-full rounded-full object-cover" alt="avatar" />
                ) : (
                  getInitials(selectedEmployee.full_name)
                )}
              </div>
              <div>
                <div className="flex items-center gap-2">
                  <h1 className="text-2xl font-extrabold text-[#004785]">{selectedEmployee.full_name}</h1>
                  {selectedEmployee.role === "admin" && (
                    <span className="px-2 py-0.5 text-[10px] font-extrabold uppercase rounded bg-blue-100 text-[#004785]">
                      Admin
                    </span>
                  )}
                </div>
                <p className="text-slate-500 text-sm">
                  {selectedEmployee.role === "admin" ? "Administrador da equipe" : "Integrante da equipe"}
                </p>
              </div>
            </div>

            <div className="flex flex-wrap gap-4">
              <StatCard icon={<ClipboardList className="w-5 h-5" />} value={empStats.em_andamento} label="Em andamento" color="text-blue-600" bg="bg-blue-100" />
              <StatCard icon={<AlertTriangle className="w-5 h-5" />} value={empStats.atrasadas} label="Atrasadas" color="text-red-500" bg="bg-red-100" />
              <StatCard icon={<CheckCircle2 className="w-5 h-5" />} value={empStats.concluidas} label="Concluídas" color="text-green-600" bg="bg-green-100" />
              <StatCard icon={<FileText className="w-5 h-5" />} value={empStats.total} label="Total de atividades" color="text-slate-600" bg="bg-slate-100" />
            </div>
          </div>

          <div className="flex flex-col lg:flex-row gap-4 bg-white p-4 rounded-xl border border-slate-200 shadow-sm">
            <div className="flex-1 relative">
              <Search className="w-4 h-4 absolute left-3 top-3 text-slate-400" />
              <input
                type="text"
                placeholder="Busca por nome, convênio, processo ou descrição da atividade..."
                className="w-full bg-slate-50 border border-slate-200 rounded-lg py-2.5 pl-9 pr-4 text-sm outline-none focus:border-[#004785]"
                value={taskSearchTerm}
                onChange={(e) => setTaskSearchTerm(e.target.value)}
              />
            </div>
            <div className="flex gap-4">
              <FilterSelect label="Período" value="Todos" icon={<Calendar className="w-4 h-4" />} />
              <FilterSelect label="Status" value="Todos" icon={<Filter className="w-4 h-4" />} />
              <button
                onClick={() => setTaskSearchTerm("")}
                className="flex items-center gap-2 px-4 py-2 text-[#004785] border border-[#004785] rounded-lg text-sm font-semibold hover:bg-blue-50 transition-colors"
              >
                <Filter className="w-4 h-4" /> Limpar filtros
              </button>
            </div>
          </div>

          <div className="bg-white rounded-xl border border-slate-200 shadow-sm overflow-hidden">
            <div className="p-5 border-b border-slate-100 flex items-center gap-2">
              <ClipboardList className="w-5 h-5 text-[#004785]" />
              <h2 className="font-bold text-lg text-[#004785]">Atividades</h2>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-sm text-left">
                <thead className="bg-slate-50 text-slate-500 uppercase text-[10px] font-bold">
                  <tr>
                    <th className="px-6 py-4">Produto</th>
                    <th className="px-6 py-4">Descrição da Atividade</th>
                    <th className="px-6 py-4">Convênio / Processo</th>
                    <th className="px-6 py-4">Prazo Final</th>
                    <th className="px-6 py-4">Atribuído Por</th>
                    <th className="px-6 py-4">Status</th>
                    <th className="px-6 py-4 text-right">Ações</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {loadingTasks ? (
                    <tr>
                      <td colSpan="7" className="px-6 py-12 text-center text-slate-500">
                        Buscando atividades...
                      </td>
                    </tr>
                  ) : filteredTasks.length === 0 ? (
                    <tr>
                      <td colSpan="7" className="px-6 py-12 text-center text-slate-500">
                        Nenhuma atividade encontrada.
                      </td>
                    </tr>
                  ) : (
                    filteredTasks.map((task) => {
                      const isAtrasada = task.status === "atrasada";
                      const isConcluida = task.status === "concluida";
                      const isAndamento = task.status === "em_andamento";
                      const ownedByMe = isAdmin && task.admin_id === user?.id;
                      const canChangeStatus = task.funcionario_id === user?.id || ownedByMe;

                      return (
                        <tr key={task.id} className="hover:bg-slate-50/50 transition-colors group">
                          <td className="px-6 py-4">
                            <div className="flex items-center gap-3">
                              <div
                                className={`w-10 h-10 rounded-full flex items-center justify-center shrink-0 
                                ${
                                  isConcluida
                                    ? "bg-green-100 text-green-600"
                                    : isAtrasada
                                    ? "bg-red-100 text-red-600"
                                    : isAndamento
                                    ? "bg-blue-100 text-blue-600"
                                    : "bg-purple-100 text-purple-600"
                                }`}
                              >
                                <FileText className="w-5 h-5" />
                              </div>
                              <div>
                                <p className="font-bold text-[#004785] text-xs max-w-[150px] truncate" title={task.produto}>
                                  {task.produto}
                                </p>
                                <p className="text-[10px] text-slate-500">{task.produto}</p>
                              </div>
                            </div>
                          </td>

                          <td className="px-6 py-4">
                            <p className="font-semibold text-slate-700 text-xs max-w-[200px] truncate" title={task.descricao}>
                              {task.descricao}
                            </p>
                            <span className="inline-block mt-1 px-2 py-0.5 bg-blue-50 text-blue-600 text-[10px] font-bold rounded-full">
                              {task.produto}
                            </span>
                          </td>

                          <td className="px-6 py-4">
                            <div className="flex items-start gap-2">
                              <FileText className="w-4 h-4 text-slate-400 shrink-0 mt-0.5" />
                              <div>
                                {task.processo ? (
                                  <button
                                    onClick={() => {
                                      navigator.clipboard.writeText(task.processo);
                                      toast.success("Copiado!");
                                    }}
                                    className="text-[#004785] font-semibold text-xs hover:underline"
                                  >
                                    {task.processo}
                                  </button>
                                ) : (
                                  <p className="text-slate-400 text-xs italic">Sem processo</p>
                                )}
                                <p className="text-[10px] text-slate-500 mt-0.5">Convênio {task.convenio || "N/A"}</p>
                              </div>
                            </div>
                          </td>

                          <td className="px-6 py-4">
                            <div className="flex items-start gap-2">
                              <Calendar className="w-4 h-4 text-slate-400 shrink-0 mt-0.5" />
                              <div>
                                <p className="font-bold text-slate-700 text-xs">
                                  {task.due_datetime ? new Date(task.due_datetime).toLocaleDateString("pt-BR") : "A definir"}
                                </p>
                                <p className="text-[10px] text-slate-500 mt-0.5">
                                  {task.due_datetime
                                    ? `às ${new Date(task.due_datetime).toLocaleTimeString("pt-BR", {
                                        hour: "2-digit",
                                        minute: "2-digit",
                                      })}`
                                    : ""}
                                </p>
                              </div>
                            </div>
                          </td>

                          <td className="px-6 py-4">
                            <div className="flex flex-col gap-1">
                              <div className="flex items-center gap-2">
                                <div className="w-6 h-6 rounded-full bg-blue-100 text-[#004785] flex items-center justify-center text-[10px] font-bold">
                                  {getInitials(task.profiles?.full_name || "Admin")}
                                </div>
                                <span className="text-xs font-semibold text-slate-700">
                                  {task.profiles?.full_name?.split(" ")[0] || "Admin"}
                                </span>
                              </div>
                              {ownedByMe && (
                                <span className="inline-flex items-center gap-1 text-[10px] font-bold text-emerald-700 bg-emerald-50 px-1.5 py-0.5 rounded w-fit">
                                  <UserCheck className="w-2.5 h-2.5" /> Atribuído por você
                                </span>
                              )}
                            </div>
                          </td>

                          <td className="px-6 py-4 whitespace-nowrap">
                            <div className="relative inline-block">
                              {updatingId === task.id && (
                                <div className="absolute inset-0 bg-white/60 flex items-center justify-center z-10 rounded-full">
                                  <Loader2 className="w-3 h-3 animate-spin text-[#004785]" />
                                </div>
                              )}
                              <select
                                value={task.status}
                                onChange={(e) => handleStatusChange(task, e.target.value)}
                                disabled={updatingId === task.id || !canChangeStatus}
                                className={`px-2.5 py-1 rounded-full text-[9px] font-bold uppercase tracking-wide outline-none appearance-none border-none text-center ${
                                  canChangeStatus ? "cursor-pointer" : "cursor-not-allowed opacity-75"
                                } ${
                                  STATUS_OPTIONS.find((opt) => opt.value === task.status)?.color || "bg-slate-100 text-slate-700"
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

                          <td className="px-6 py-4 text-right">
                            <div className="flex items-center justify-end gap-1">
                              <button
                                onClick={() => {
                                  setSelectedTaskForChat(task);
                                  setChatModalOpen(true);
                                  markAsRead(task.id);
                                }}
                                title="Chat da demanda"
                                className="relative w-7 h-7 rounded bg-blue-50 text-blue-500 hover:bg-blue-100 hover:text-blue-700 flex items-center justify-center transition-colors"
                              >
                                <MessageCircle className="w-3.5 h-3.5" />
                                {unreadMap[task.id] > 0 && (
                                  <span className="absolute -top-1.5 -right-1.5 flex h-3.5 w-3.5 items-center justify-center rounded-full bg-red-500 text-[8px] font-bold text-white shadow-sm animate-pulse">
                                    {unreadMap[task.id]}
                                  </span>
                                )}
                              </button>

                              <button
                                onClick={() => {
                                  setSelectedTaskForObs(task);
                                  setObsModalOpen(true);
                                }}
                                title="Observações"
                                className="w-7 h-7 rounded bg-blue-50 text-blue-500 hover:bg-blue-100 hover:text-blue-700 flex items-center justify-center transition-colors"
                              >
                                <MessageSquare className="w-3.5 h-3.5" />
                              </button>

                              {ownedByMe && (
                                <>
                                  <button
                                    onClick={() => setTaskToEdit(task)}
                                    title="Editar demanda"
                                    className="w-7 h-7 rounded bg-blue-50 text-blue-500 hover:bg-blue-100 hover:text-blue-700 flex items-center justify-center transition-colors"
                                  >
                                    <Edit className="w-3.5 h-3.5" />
                                  </button>

                                  <button
                                    onClick={() => handleQuickComplete(task, task.is_finalizado)}
                                    disabled={updatingId === task.id}
                                    title={task.is_finalizado ? "Reabrir demanda" : "Finalizar demanda"}
                                    className={`w-7 h-7 rounded flex items-center justify-center transition-colors ${
                                      task.is_finalizado
                                        ? "bg-emerald-50 text-emerald-500 hover:bg-emerald-100 hover:text-emerald-700"
                                        : "bg-slate-50 text-slate-400 hover:bg-slate-100 hover:text-slate-600"
                                    }`}
                                  >
                                    <CheckCircle2 className="w-3.5 h-3.5" />
                                  </button>

                                  <button
                                    onClick={() => handleArchive(task)}
                                    title="Arquivar demanda"
                                    className="w-7 h-7 rounded bg-amber-50 text-amber-500 hover:bg-amber-100 hover:text-amber-700 flex items-center justify-center transition-colors"
                                  >
                                    <Archive className="w-3.5 h-3.5" />
                                  </button>

                                  <button
                                    disabled={deletingId === task.id}
                                    onClick={() => handleDelete(task)}
                                    title="Excluir demanda"
                                    className="w-7 h-7 rounded bg-red-50 text-red-500 hover:bg-red-100 hover:text-red-700 flex items-center justify-center transition-colors"
                                  >
                                    {deletingId === task.id ? (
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

            <div className="p-4 border-t border-slate-100 flex items-center justify-between text-xs text-slate-500">
              <p>Mostrando {filteredTasks.length} atividades</p>
              <div className="flex items-center gap-1">
                <button className="w-6 h-6 flex items-center justify-center rounded hover:bg-slate-100">&lt;</button>
                <button className="w-6 h-6 flex items-center justify-center rounded bg-[#004785] text-white font-bold">1</button>
                <button className="w-6 h-6 flex items-center justify-center rounded hover:bg-slate-100 font-medium">2</button>
                <button className="w-6 h-6 flex items-center justify-center rounded hover:bg-slate-100">&gt;</button>
              </div>
            </div>
          </div>
        </div>

        <ChatModal
          taskId={selectedTaskForChat?.id}
          taskDescricao={selectedTaskForChat?.descricao}
          isOpen={chatModalOpen}
          onClose={() => setChatModalOpen(false)}
        />

        <ObservationModal
          taskId={selectedTaskForObs?.id}
          taskDescricao={selectedTaskForObs?.descricao}
          isOpen={obsModalOpen}
          onClose={() => setObsModalOpen(false)}
        />
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-[#f8fafc] text-slate-900 font-sans p-4 lg:p-8 transition-colors duration-300">
      <div className="max-w-[1600px] mx-auto grid grid-cols-1 xl:grid-cols-12 gap-6 xl:gap-8">
        <div className="xl:col-span-9 space-y-6">
          <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
            <div className="flex items-center gap-3">
              <div className="p-2.5 bg-blue-100 text-[#004785] rounded-xl">
                <Users className="w-6 h-6" />
              </div>
              <div>
                <h1 className="text-2xl font-extrabold text-[#004785]">Painel de Equipe</h1>
                <p className="text-sm text-slate-500 mt-0.5">
                  Visualize os integrantes da sua equipe, acompanhe as atividades e mantenha o trabalho sempre organizado.
                </p>
              </div>
            </div>

            <div className="relative w-full md:w-72">
              <Search className="w-4 h-4 absolute left-3 top-3 text-slate-400" />
              <input
                type="text"
                placeholder="Busca por nome"
                className="w-full bg-white border border-slate-200 rounded-xl py-2.5 pl-10 pr-4 text-sm outline-none focus:border-[#004785] shadow-sm"
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
              />
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-5">
            {filteredEquipe.map((emp) => {
              const stats = getStats(emp.id);
              return (
                <Card
                  key={emp.id}
                  className="bg-white rounded-2xl border border-slate-200 shadow-sm hover:shadow-md hover:border-[#004785]/30 transition-all group overflow-hidden flex flex-col"
                >
                  <CardContent className="p-5 flex-1 flex flex-col justify-between">
                    <div>
                      <div className="flex items-start justify-between mb-5">
                        <div className="flex items-center gap-3 overflow-hidden">
                          <div className="w-12 h-12 rounded-full bg-blue-50 text-[#004785] flex items-center justify-center text-lg font-black shrink-0 shadow-inner">
                            {emp.avatar_url ? (
                              <img src={emp.avatar_url} className="w-full h-full rounded-full object-cover" alt={emp.full_name} />
                            ) : (
                              getInitials(emp.full_name)
                            )}
                          </div>
                          <div className="flex items-center gap-1.5 overflow-hidden">
                            <p className="font-bold text-[#004785] text-sm leading-tight truncate group-hover:text-blue-700 transition-colors">
                              {emp.full_name}
                            </p>
                            {emp.role === "admin" && (
                              <span className="px-1.5 py-0.5 text-[9px] font-extrabold uppercase rounded bg-blue-100 text-[#004785] shrink-0">
                                Admin
                              </span>
                            )}
                          </div>
                        </div>
                      </div>

                      <div className="grid grid-cols-3 gap-2.5 mb-6">
                        <div className="flex flex-col items-center justify-center p-2.5 rounded-xl bg-slate-50/80 border border-slate-100">
                          <div className="flex items-center gap-1.5 mb-1.5">
                            <span className="w-2 h-2 rounded-full bg-blue-500"></span>
                            <span className="text-base font-black text-slate-800 leading-none">{stats.em_andamento}</span>
                          </div>
                          <span className="text-[10px] text-slate-500 font-bold uppercase tracking-wider text-center leading-tight">
                            Em andamento
                          </span>
                        </div>

                        <div className="flex flex-col items-center justify-center p-2.5 rounded-xl bg-slate-50/80 border border-slate-100">
                          <div className="flex items-center gap-1.5 mb-1.5">
                            <AlertTriangle className="w-3.5 h-3.5 text-red-500" />
                            <span className="text-base font-black text-slate-800 leading-none">{stats.atrasadas}</span>
                          </div>
                          <span className="text-[10px] text-slate-500 font-bold uppercase tracking-wider text-center leading-tight">
                            Atrasadas
                          </span>
                        </div>

                        <div className="flex flex-col items-center justify-center p-2.5 rounded-xl bg-slate-50/80 border border-slate-100">
                          <div className="flex items-center gap-1.5 mb-1.5">
                            <CheckCircle2 className="w-3.5 h-3.5 text-emerald-500" />
                            <span className="text-base font-black text-slate-800 leading-none">{stats.concluidas}</span>
                          </div>
                          <span className="text-[10px] text-slate-500 font-bold uppercase tracking-wider text-center leading-tight">
                            Concluídas
                          </span>
                        </div>
                      </div>
                    </div>

                    <div>
                      <Button
                        variant="outline"
                        className="w-full border-blue-100 text-[#004785] hover:bg-blue-50 hover:border-blue-200 font-bold transition-all rounded-xl text-xs py-2"
                        onClick={() => setSelectedEmployee(emp)}
                      >
                        Ver atividades →
                      </Button>
                    </div>
                  </CardContent>
                </Card>
              );
            })}
          </div>
        </div>

        <div className="hidden xl:block xl:col-span-3 space-y-6">
          <div className="bg-white rounded-xl border border-slate-200 shadow-sm p-6 flex items-center gap-4">
            <div className="w-12 h-12 rounded-full bg-blue-50 text-[#004785] flex items-center justify-center shrink-0">
              <Users className="w-6 h-6" />
            </div>
            <div>
              <p className="text-2xl font-black text-[#004785] leading-none mb-1">{equipe.length}</p>
              <p className="text-xs text-slate-500 font-medium">Integrantes da equipe</p>
            </div>
          </div>

          <div className="bg-white rounded-xl border border-slate-200 shadow-sm p-6">
            <div className="flex items-center gap-2 mb-6">
              <PieChart className="w-5 h-5 text-[#004785]" />
              <h3 className="font-bold text-slate-800 text-sm">Distribuição por status</h3>
            </div>
            <div className="space-y-4">
              <ProgressBar label="Em andamento" count={globalStats.em_andamento} color="bg-blue-500" />
              <ProgressBar label="Atrasadas" count={globalStats.atrasadas} color="bg-red-500" />
              <ProgressBar label="Concluídas" count={globalStats.concluidas} color="bg-emerald-500" />
            </div>
          </div>

          <div className="bg-gradient-to-b from-[#f0f5ff] to-white rounded-xl border border-blue-100 shadow-sm p-8 text-center flex flex-col items-center justify-center">
            <Calendar className="w-6 h-6 text-[#004785] mb-3" />
            <p className="text-sm font-bold text-[#004785] leading-relaxed">
              Juntos, tornamos as demandas em resultados.
            </p>
            <Users className="w-16 h-16 text-[#004785] mt-6 opacity-20" />
            <div className="w-8 h-1 bg-[#004785] mt-4 rounded-full opacity-20"></div>
          </div>
        </div>
      </div>
    </div>
  );
}

function StatCard({ icon, value, label, color, bg }) {
  return (
    <div className="bg-white rounded-xl border border-slate-200 p-4 flex items-center gap-4 shadow-sm w-full lg:w-auto lg:min-w-[180px]">
      <div className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 ${bg} ${color}`}>
        {icon}
      </div>
      <div>
        <p className="text-xl font-black text-slate-800 leading-none mb-1">{value}</p>
        <p className="text-[10px] text-slate-500 font-semibold">{label}</p>
      </div>
    </div>
  );
}

function FilterSelect({ label, value, icon }) {
  return (
    <div className="flex-1 bg-slate-50 border border-slate-200 rounded-lg p-2.5 flex items-center gap-3">
      <div className="text-slate-400">{icon}</div>
      <div>
        <p className="text-[9px] text-slate-500 font-bold uppercase">{label}</p>
        <p className="text-xs font-semibold text-slate-800">{value}</p>
      </div>
    </div>
  );
}

function ProgressBar({ label, count, color }) {
  const percent = count > 0 ? Math.min(100, Math.max(10, count * 5)) : 0;
  return (
    <div className="flex items-center gap-3">
      <div className={`w-2 h-2 rounded-full ${color} shrink-0`}></div>
      <span className="text-xs text-slate-600 font-medium w-24">{label}</span>
      <div className="flex-1 h-2.5 bg-slate-100 rounded-full overflow-hidden">
        <div className={`h-full ${color} rounded-full`} style={{ width: `${percent}%` }}></div>
      </div>
      <span className="text-xs font-black text-slate-800 w-6 text-right">{count}</span>
    </div>
  );
}