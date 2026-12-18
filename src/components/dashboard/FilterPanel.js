"use client";

import { useState, useEffect } from "react";
import { Filter, X, Calendar, UserCheck } from "lucide-react";
import { supabase } from "@/lib/supabaseClient";

const STATUS_OPTIONS = [
  { value: "nao_iniciado", label: "Não Iniciada" },
  { value: "pendente", label: "Pendente" },
  { value: "em_andamento", label: "Em Andamento" },
  { value: "concluida", label: "Concluída" },
  { value: "atrasada", label: "Atrasada" },
];

const PRODUCT_OPTIONS = [
  "Planilha",
  "Documento",
  "Relatório",
  "Parecer",
  "Nota Técnica",
  "Ofício",
  "Despacho",
  "Outro",
];

export default function FiltersPanel({
  selectedStatuses,
  setSelectedStatuses,
  selectedProducts,
  setSelectedProducts,
  startDateFilter,
  setStartDateFilter,
  endDateFilter,
  setEndDateFilter,
  selectedPersonId,
  setSelectedPersonId,
  selectedAssignerId,
  setSelectedAssignerId,
  isAdmin,
  currentUserId,
}) {
  const [isOpen, setIsOpen] = useState(false);
  const [allPeople, setAllPeople] = useState([]);
  const [admins, setAdmins] = useState([]);

  useEffect(() => {
    if (!isOpen) return;

    async function loadPeople() {
      const { data: profiles } = await supabase
        .from("profiles")
        .select("id, full_name, role")
        .order("full_name", { ascending: true });

      if (profiles) {
        setAllPeople(profiles);
        setAdmins(profiles.filter((p) => p.role === "admin"));
      }
    }

    loadPeople();
  }, [isOpen]);

  const toggleStatus = (value) => {
    if (selectedStatuses.includes(value)) {
      setSelectedStatuses(selectedStatuses.filter((s) => s !== value));
    } else {
      setSelectedStatuses([...selectedStatuses, value]);
    }
  };

  const toggleProduct = (value) => {
    if (selectedProducts.includes(value)) {
      setSelectedProducts(selectedProducts.filter((p) => p !== value));
    } else {
      setSelectedProducts([...selectedProducts, value]);
    }
  };

  const clearFilters = () => {
    setSelectedStatuses([]);
    setSelectedProducts([]);
    setStartDateFilter("");
    setEndDateFilter("");
    if (setSelectedPersonId) setSelectedPersonId("");
    if (setSelectedAssignerId) setSelectedAssignerId("");
  };

  const activeCount =
    selectedStatuses.length +
    selectedProducts.length +
    (startDateFilter ? 1 : 0) +
    (endDateFilter ? 1 : 0) +
    (selectedPersonId ? 1 : 0) +
    (selectedAssignerId ? 1 : 0);

  const hasActiveFilters = activeCount > 0;

  return (
    <>
      <button
        onClick={() => setIsOpen(true)}
        className={`relative flex items-center gap-2 px-5 py-2.5 rounded-xl text-sm font-bold transition-all shadow-sm border ${
          hasActiveFilters
            ? "bg-blue-50 border-blue-200 text-[#004785]"
            : "bg-white border-slate-200 text-slate-800 hover:bg-slate-50"
        }`}
      >
        <Filter className="w-4 h-4" />
        <span>Filtros</span>
        {hasActiveFilters && (
          <span className="absolute -top-1.5 -right-1.5 flex h-5 w-5 items-center justify-center rounded-full bg-[#004785] text-[10px] font-bold text-white shadow-sm">
            {activeCount}
          </span>
        )}
      </button>

      {isOpen && (
        <div className="fixed inset-0 z-50 flex justify-end">
          <div
            className="absolute inset-0 bg-slate-900/20 backdrop-blur-sm transition-opacity"
            onClick={() => setIsOpen(false)}
          />
          <div className="relative w-full max-w-md bg-white h-full shadow-2xl flex flex-col animate-in slide-in-from-right duration-300">
            <div className="p-6 border-b border-slate-100 flex justify-between items-start bg-white">
              <div>
                <h3 className="text-lg font-bold text-slate-900">Filtros Avançados</h3>
                <p className="text-xs text-slate-500 mt-1">Refine a busca das demandas</p>
              </div>
              <button
                onClick={() => setIsOpen(false)}
                className="text-slate-400 hover:text-slate-700 bg-slate-50 hover:bg-slate-100 p-2 rounded-full transition-colors"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-6 space-y-7 flex-1 overflow-y-auto">
              <div>
                <h4 className="text-sm font-bold text-slate-800 mb-3 flex items-center gap-1.5">
                  <Calendar className="w-4 h-4 text-[#004785]" /> Data de Atribuição / Inserção
                </h4>
                <div className="grid grid-cols-2 gap-3">
                  <div className="space-y-1">
                    <label className="text-[11px] font-semibold text-slate-500">De</label>
                    <input
                      type="date"
                      value={startDateFilter || ""}
                      onChange={(e) => setStartDateFilter(e.target.value)}
                      className="w-full px-3 py-2 rounded-lg border border-slate-200 text-xs text-slate-700 outline-none focus:border-[#004785]"
                    />
                  </div>
                  <div className="space-y-1">
                    <label className="text-[11px] font-semibold text-slate-500">Até</label>
                    <input
                      type="date"
                      value={endDateFilter || ""}
                      onChange={(e) => setEndDateFilter(e.target.value)}
                      className="w-full px-3 py-2 rounded-lg border border-slate-200 text-xs text-slate-700 outline-none focus:border-[#004785]"
                    />
                  </div>
                </div>
              </div>

              <div className="space-y-4">
                <h4 className="text-sm font-bold text-slate-800 flex items-center gap-1.5">
                  <UserCheck className="w-4 h-4 text-[#004785]" /> Pessoa
                </h4>

                {setSelectedPersonId && (
                  <div className="space-y-1.5">
                    <label className="text-[11px] font-semibold text-slate-500">
                      Funcionário / Responsável
                    </label>
                    <select
                      value={selectedPersonId || ""}
                      onChange={(e) => setSelectedPersonId(e.target.value)}
                      className="w-full px-3 py-2.5 rounded-lg border border-slate-200 text-xs text-slate-700 bg-white outline-none focus:border-[#004785]"
                    >
                      <option value="">Todas as pessoas (funcionários e admins)</option>
                      {allPeople.map((person) => (
                        <option key={person.id} value={person.id}>
                          {person.full_name}
                          {person.id === currentUserId ? " (Você)" : ""}
                          {person.role === "admin" ? " (Admin)" : ""}
                        </option>
                      ))}
                    </select>
                  </div>
                )}

                {setSelectedAssignerId && (
                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between">
                      <label className="text-[11px] font-semibold text-slate-500">
                        Atribuído por (Admin)
                      </label>
                      {isAdmin && currentUserId && (
                        <button
                          type="button"
                          onClick={() =>
                            setSelectedAssignerId(
                              selectedAssignerId === currentUserId ? "" : currentUserId
                            )
                          }
                          className={`text-[11px] font-bold px-2 py-0.5 rounded transition-colors ${
                            selectedAssignerId === currentUserId
                              ? "bg-[#004785] text-white"
                              : "bg-blue-50 text-[#004785] hover:bg-blue-100"
                          }`}
                        >
                          Apenas minhas atribuições
                        </button>
                      )}
                    </div>
                    <select
                      value={selectedAssignerId || ""}
                      onChange={(e) => setSelectedAssignerId(e.target.value)}
                      className="w-full px-3 py-2.5 rounded-lg border border-slate-200 text-xs text-slate-700 bg-white outline-none focus:border-[#004785]"
                    >
                      <option value="">Todos os responsáveis pela atribuição</option>
                      {admins.map((adm) => (
                        <option key={adm.id} value={adm.id}>
                          {adm.id === currentUserId ? `${adm.full_name} (Você)` : adm.full_name}
                        </option>
                      ))}
                    </select>
                  </div>
                )}
              </div>

              {/* Status */}
              <div>
                <h4 className="text-sm font-bold text-slate-800 mb-3">Status</h4>
                <div className="flex flex-wrap gap-2">
                  {STATUS_OPTIONS.map((opt) => (
                    <button
                      key={opt.value}
                      type="button"
                      onClick={() => toggleStatus(opt.value)}
                      className={`px-4 py-2 rounded-lg text-xs font-medium transition-all border ${
                        selectedStatuses.includes(opt.value)
                          ? "bg-blue-50 text-[#004785] border-blue-200 font-bold"
                          : "bg-white text-slate-600 border-slate-200 hover:border-slate-300 hover:bg-slate-50"
                      }`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <h4 className="text-sm font-bold text-slate-800 mb-3">Tipo de Produto</h4>
                <div className="flex flex-wrap gap-2">
                  {PRODUCT_OPTIONS.map((prod) => (
                    <button
                      key={prod}
                      type="button"
                      onClick={() => toggleProduct(prod)}
                      className={`px-4 py-2 rounded-lg text-xs font-medium transition-all border ${
                        selectedProducts.includes(prod)
                          ? "bg-blue-50 text-[#004785] border-blue-200 font-bold"
                          : "bg-white text-slate-600 border-slate-200 hover:border-slate-300 hover:bg-slate-50"
                      }`}
                    >
                      {prod}
                    </button>
                  ))}
                </div>
              </div>
            </div>

            <div className="p-6 border-t border-slate-100 flex gap-3 bg-white">
              <button
                type="button"
                onClick={clearFilters}
                disabled={!hasActiveFilters}
                className="flex-1 px-4 py-3 rounded-xl text-sm font-semibold bg-slate-50 text-slate-600 hover:bg-slate-100 transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
              >
                Limpar
              </button>
              <button
                type="button"
                onClick={() => setIsOpen(false)}
                className="flex-[2] px-4 py-3 rounded-xl text-sm font-bold bg-[#004785] text-white hover:bg-[#003566] transition-colors shadow-sm"
              >
                Aplicar Filtros
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}