'use client';

import React, { useState, useEffect } from "react";
import { Button } from "@/components/ui/button";
import { X, Plus, Loader2 } from "lucide-react";
import { supabase } from "@/lib/supabaseClient";
import { useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";

export default function NovaDemandaDialog({ taskToEdit, setTaskToEdit }) {
  const queryClient = useQueryClient();
  const [isOpen, setIsOpen] = useState(false);
  const [loading, setLoading] = useState(false);
  const [funcionarios, setFuncionarios] = useState([]);

  const [formData, setFormData] = useState({
    funcionario_id: "",
    funcionario_nome: "",
    descricao: "",
    produto: "Planilha",
    expected_time: "",
    expected_date: "",
    start_date: "",
    processo: "",
    conv_type: "Convênio",
    convenio: "",
    conv_year: "",
    convenente: "",
  });

  useEffect(() => {
    if (taskToEdit) {
      setFormData(taskToEdit);
      setIsOpen(true);
    }
  }, [taskToEdit]);

  useEffect(() => {
    if (isOpen) {
      async function fetchFuncs() {
        const { data } = await supabase
          .from("profiles")
          .select("id, full_name, role")
          .order("full_name", { ascending: true });

        if (data) setFuncionarios(data);
      }
      fetchFuncs();
    }
  }, [isOpen]);

  const handleChange = (e) => {
    const { name, value } = e.target;
    setFormData((prev) => ({ ...prev, [name]: value }));
  };

  const handleEmployeeChange = (e) => {
    const id = e.target.value;
    const func = funcionarios.find((f) => f.id === id);
    setFormData((prev) => ({
      ...prev,
      funcionario_id: id,
      funcionario_nome: func?.full_name || "",
    }));
  };

  async function handleSave(e) {
    e.preventDefault();
    setLoading(true);
    try {
      const {
        data: { user },
      } = await supabase.auth.getUser();

      const finalData = { ...formData };
      delete finalData.start_time;
      delete finalData.end_time;

      if (finalData.expected_time === "" || finalData.expected_time === null) {
        finalData.expected_time = null;
      } else {
        const parsed = Number(finalData.expected_time);
        finalData.expected_time = isNaN(parsed) ? null : parsed;
      }

      if (finalData.expected_date) {
        finalData.due_datetime = `${finalData.expected_date}T23:59:00`;
      } else {
        finalData.due_datetime = null;
      }

      if (!finalData.processo || finalData.processo === "0000000" || finalData.processo.length < 4) {
        finalData.processo = null;
      }

      finalData.expected_date = finalData.expected_date || null;
      finalData.start_date = finalData.start_date || null;
      finalData.convenio = finalData.convenio || null;
      finalData.conv_year = finalData.conv_year || null;
      finalData.convenente = finalData.convenente || null;

      if (taskToEdit) {
        const { error } = await supabase
          .from("tasks")
          .update(finalData)
          .eq("id", taskToEdit.id);

        if (error) throw error;
        toast.success("Demanda atualizada com sucesso!");
      } else {
        const { error } = await supabase.from("tasks").insert([
          {
            ...finalData,
            admin_id: user.id,
            status: "nao_iniciado",
          },
        ]);

        if (error) throw error;
        toast.success("Demanda atribuída!");

        try {
          const { data: empData } = await supabase
            .from("profiles")
            .select("email")
            .eq("id", formData.funcionario_id)
            .single();

          if (empData?.email) {
            await fetch("/api/send-email", {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({
                email: empData.email,
                funcionarioNome: formData.funcionario_nome,
                adminNome: user.user_metadata?.full_name || "Administração DITRE",
                demanda: formData.descricao,
                prazo: formData.expected_date,
                tipo: "atribuicao",
              }),
            });
          }
        } catch (emailError) {
          console.error("Falha no e-mail:", emailError);
        }
      }

      setIsOpen(false);
      if (setTaskToEdit) setTaskToEdit(null);
      queryClient.invalidateQueries(["demandas"]);
      queryClient.invalidateQueries(["equipe"]);
    } catch (error) {
      toast.error("Erro ao salvar: " + error.message);
    } finally {
      setLoading(false);
    }
  }

  return (
    <>
      <Button
        onClick={() => {
          if (setTaskToEdit) setTaskToEdit(null);
          setIsOpen(true);
        }}
        className="bg-[#004785] hover:bg-[#003566] gap-2"
      >
        <Plus className="w-4 h-4" /> {taskToEdit ? "Editar Demanda" : "Atribuir Nova Demanda"}
      </Button>

      {isOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-sm p-4 overflow-y-auto">
          <div className="bg-white dark:bg-slate-900 w-full max-w-3xl rounded-xl shadow-2xl my-8">
            <div className="px-6 py-4 border-b flex items-center justify-between bg-slate-50 dark:bg-slate-800">
              <h3 className="font-bold text-foreground">
                {taskToEdit ? "Editar Demanda" : "Nova Atribuição de Demanda"}
              </h3>
              <button
                onClick={() => {
                  setIsOpen(false);
                  if (setTaskToEdit) setTaskToEdit(null);
                }}
                className="text-slate-400 hover:text-foreground"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSave} className="p-6 grid grid-cols-1 md:grid-cols-3 gap-4">
              <div className="space-y-2">
                <label className="text-xs font-medium">Funcionário / Responsável</label>
                <select
                  name="funcionario_id"
                  onChange={handleEmployeeChange}
                  value={formData.funcionario_id}
                  className="w-full p-2 rounded-md border bg-background text-sm"
                  required
                >
                  <option value="">Selecione...</option>
                  {funcionarios.map((f) => (
                    <option key={f.id} value={f.id}>
                      {f.full_name} {f.role === "admin" ? "(Admin)" : ""}
                    </option>
                  ))}
                </select>
              </div>

              <div className="space-y-2">
                <label className="text-xs font-medium">Número do Processo (Opcional)</label>
                <input
                  name="processo"
                  placeholder="0000.000/0000-00"
                  value={formData.processo || ""}
                  className="w-full p-2 rounded-md border bg-background text-sm"
                  onChange={handleChange}
                />
              </div>

              <div className="space-y-2">
                <label className="text-xs font-medium">Tipo de Produto</label>
                <select
                  name="produto"
                  value={formData.produto}
                  onChange={handleChange}
                  className="w-full p-2 rounded-md border bg-background text-sm"
                >
                  <option value="Planilha">Planilha</option>
                  <option value="Relatório - Técnico Físico">Relatório - Técnico Físico</option>
                  <option value="Relatório - Físico Financeiro">Relatório - Físico Financeiro</option>
                  <option value="Parecer de Prestação de Contas">Parecer de Prestação de Contas</option>
                  <option value="Nota Técnica">Nota Técnica</option>
                  <option value="Análise de Aceite">Análise de Aceite</option>
                  <option value="Sistemas para Liberação de Recursos">Sistemas para Liberação de Recursos</option>
                  <option value="Termo TCE">Termo TCE</option>
                  <option value="Sistemas para TCE">Sistemas para TCE</option>
                  <option value="Verificação para Prorrogação de Vigência">Verificação para Prorrogação de Vigência</option>
                  <option value="Sistemas para Prorrogação de Vigência">Sistemas para Prorrogação de Vigência</option>
                  <option value="Verificação de Ajuste">Verificação de Ajuste</option>
                  <option value="Publicação">Publicação</option>
                  <option value="RAP">RAP - Restos a Pagar</option>
                  <option value="Sistema de Prestação de Contas">Sistema de Prestação de Contas</option>
                  <option value="Outro">Outro</option>
                </select>
              </div>

              <div className="space-y-2 md:col-span-3">
                <label className="text-xs font-medium">Descrição da Demanda</label>
                <textarea
                  name="descricao"
                  rows="2"
                  value={formData.descricao}
                  className="w-full p-2 rounded-md border bg-background text-sm"
                  onChange={handleChange}
                  required
                />
              </div>

              <div className="space-y-2">
                <label className="text-xs font-medium">Carga Horária (Estimada)</label>
                <input
                  name="expected_time"
                  type="number"
                  placeholder="Ex: 2"
                  value={formData.expected_time ?? ""}
                  className="w-full p-2 rounded-md border bg-background text-sm"
                  onChange={handleChange}
                />
              </div>

              <div className="space-y-2">
                <label className="text-xs font-medium">Data de Início</label>
                <input
                  name="start_date"
                  type="date"
                  value={formData.start_date || ""}
                  className="w-full p-2 rounded-md border bg-background text-sm"
                  onChange={handleChange}
                />
              </div>

              <div className="space-y-2">
                <label className="text-xs font-medium">Prazo (Data Esperada)</label>
                <input
                  name="expected_date"
                  type="date"
                  value={formData.expected_date || ""}
                  className="w-full p-2 rounded-md border bg-background text-sm"
                  onChange={handleChange}
                  required
                />
              </div>

              <div className="space-y-2">
                <label className="text-xs font-medium">Tipo de Vínculo</label>
                <select
                  name="conv_type"
                  value={formData.conv_type}
                  onChange={handleChange}
                  className="w-full p-2 rounded-md border bg-background text-sm"
                >
                  <option value="Convênio">Convênio</option>
                  <option value="TED">TED</option>
                </select>
              </div>

              <div className="space-y-2 md:col-span-2">
                <label className="text-xs font-medium">Número do {formData.conv_type}</label>
                <div className="flex gap-2">
                  <input
                    name="convenio"
                    placeholder="Nº Convênio/TED"
                    className="w-full p-2 rounded-md border bg-background text-sm"
                    onChange={handleChange}
                    value={formData.convenio || ""}
                  />
                  <input
                    name="conv_year"
                    placeholder="Ano"
                    className="w-24 p-2 rounded-md border bg-background text-sm"
                    onChange={handleChange}
                    value={formData.conv_year || ""}
                  />
                </div>
              </div>

              <div className="space-y-2 md:col-span-3">
                <label className="text-xs font-medium">
                  {formData.conv_type === "TED" ? "Parceiro" : "Convenente"}
                </label>
                <input
                  name="convenente"
                  className="w-full p-2 rounded-md border bg-background text-sm"
                  onChange={handleChange}
                  value={formData.convenente || ""}
                />
              </div>

              <div className="md:col-span-3 flex justify-end gap-3 mt-4">
                <Button
                  variant="ghost"
                  type="button"
                  onClick={() => {
                    setIsOpen(false);
                    if (setTaskToEdit) setTaskToEdit(null);
                  }}
                >
                  Cancelar
                </Button>
                <Button className="bg-[#004785] hover:bg-[#003566]" type="submit" disabled={loading}>
                  {loading ? <Loader2 className="w-4 h-4 animate-spin mr-2" /> : null}
                  {taskToEdit ? "Salvar Alterações" : "Atribuir Demanda"}
                </Button>
              </div>
            </form>
          </div>
        </div>
      )}
    </>
  );
}