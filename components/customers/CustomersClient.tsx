"use client";

import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { Search, Plus, Eye, Pencil, Phone, MapPin } from "lucide-react";
import { customerSchema, type CustomerInput } from "@/schemas/customer";
import {
  useCreateCustomerMutation,
  useCustomersQuery,
  useUpdateCustomerMutation,
} from "@/hooks/useLoanManagerQueries";
import { useHasPermission } from "@/components/providers/UserProvider";
import { useDebounce } from "@/hooks/useDebounce";
import { formatINR } from "@/lib/calculations/money";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input, Label, Select, Textarea } from "@/components/ui/input";
import { Modal } from "@/components/ui/modal";
import { Table, Td, Th } from "@/components/ui/table";
import { FetchingIndicator } from "@/components/ui/skeleton";

export interface CustomerRow {
  id: string;
  customerCode: string;
  name: string;
  phone: string;
  alternatePhone: string;
  address: string;
  occupation: string;
  referenceName: string;
  notes: string;
  status: "active" | "inactive";
  totalLoansCount: number;
  activeLoansCount: number;
  activePrincipalPaise: number;
  hasOverdue: boolean;
  createdAt: string;
}

export function CustomersClient({
  initialCustomers,
  initialSearch,
}: {
  initialCustomers: CustomerRow[];
  initialSearch: string;
}) {
  const router = useRouter();
  const canManageCustomers = useHasPermission("customers:manage");
  const [search, setSearch] = React.useState(initialSearch);
  const debouncedSearch = useDebounce(search, 250);
  const [modalOpen, setModalOpen] = React.useState(false);
  const [editing, setEditing] = React.useState<CustomerRow | null>(null);
  const [serverError, setServerError] = React.useState("");

  const { data: customers = initialCustomers, isFetching } = useCustomersQuery(
    debouncedSearch,
    initialCustomers,
    debouncedSearch === initialSearch
  );
  const createMutation = useCreateCustomerMutation();
  const updateMutation = useUpdateCustomerMutation();

  const {
    register,
    handleSubmit,
    reset,
    formState: { errors, isSubmitting },
  } = useForm<CustomerInput>({
    resolver: zodResolver(customerSchema),
    defaultValues: {
      name: "",
      phone: "",
      alternatePhone: "",
      address: "",
      occupation: "",
      referenceName: "",
      notes: "",
      status: "active",
    },
  });

  const openCreate = React.useCallback(() => {
    setEditing(null);
    setServerError("");
    reset({
      name: "",
      phone: "",
      alternatePhone: "",
      address: "",
      occupation: "",
      referenceName: "",
      notes: "",
      status: "active",
    });
    setModalOpen(true);
  }, [reset]);

  const openEdit = React.useCallback(
    (c: CustomerRow) => {
      setEditing(c);
      setServerError("");
      reset({
        name: c.name,
        phone: c.phone,
        alternatePhone: c.alternatePhone,
        address: c.address,
        occupation: c.occupation,
        referenceName: c.referenceName,
        notes: c.notes,
        status: c.status,
      });
      setModalOpen(true);
    },
    [reset]
  );

  const onSubmit = React.useCallback(
    async (values: CustomerInput) => {
      setServerError("");
      const res = editing
        ? await updateMutation.mutateAsync({ id: editing.id, input: values })
        : await createMutation.mutateAsync(values);
      if (!res.ok) {
        setServerError(res.error);
        return;
      }
      setModalOpen(false);
      router.refresh();
    },
    [createMutation, editing, router, updateMutation]
  );

  const filtered = React.useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return customers;
    return customers.filter(
      (c) =>
        c.name.toLowerCase().includes(q) ||
        c.phone.toLowerCase().includes(q) ||
        c.customerCode.toLowerCase().includes(q)
    );
  }, [customers, search]);

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-900 tracking-tight">Customers</h1>
          <p className="text-sm text-slate-500">
            Searchable register of borrowers, active balances, and payment statements
          </p>
        </div>
        {canManageCustomers && (
          <Button onClick={openCreate}>
            <Plus className="h-4 w-4" />
            Add Customer
          </Button>
        )}
      </div>

      <Card>
        <div className="p-4 border-b border-slate-100 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="relative w-full sm:max-w-sm">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400" />
            <Input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search by name, mobile, or code..."
              className="pl-9"
            />
          </div>
          <div className="flex items-center gap-2.5">
            <FetchingIndicator isFetching={isFetching} label="Fetching customers..." />
            <p className="text-xs text-slate-500">
              Showing <span className="font-semibold text-slate-800">{filtered.length}</span>{" "}
              customer{filtered.length === 1 ? "" : "s"}
            </p>
          </div>
        </div>

        <Table>
          <thead>
            <tr>
              <Th>#</Th>
              <Th>Name</Th>
              <Th>Mobile</Th>
              <Th>Active Principal</Th>
              <Th>Loans</Th>
              <Th>Status</Th>
              <Th className="text-right">Actions</Th>
            </tr>
          </thead>
          <tbody>
            {filtered.length === 0 ? (
              <tr>
                <Td colSpan={7} className="py-10 text-center text-slate-500">
                  No customers matched your search. Click &ldquo;Add Customer&rdquo; to register one.
                </Td>
              </tr>
            ) : (
              filtered.map((c, idx) => (
                <tr key={c.id} className="hover:bg-slate-50/70 transition-colors">
                  <Td className="font-mono text-xs text-slate-500">{idx + 1}</Td>
                  <Td>
                    <Link
                      href={`/customers/${c.id}`}
                      className="font-semibold text-slate-900 hover:text-emerald-700"
                    >
                      {c.name}
                    </Link>
                    <p className="text-xs text-slate-400 flex items-center gap-1 mt-0.5">
                      <span className="font-mono">{c.customerCode}</span>
                      <span>&middot;</span>
                      <MapPin className="h-3 w-3 inline" />
                      <span className="truncate max-w-[220px]">{c.address}</span>
                    </p>
                  </Td>
                  <Td>
                    <span className="inline-flex items-center gap-1.5 text-slate-700 font-medium">
                      <Phone className="h-3.5 w-3.5 text-slate-400" />
                      {c.phone}
                    </span>
                  </Td>
                  <Td className="font-semibold tabular-nums text-slate-900">
                    {c.activePrincipalPaise > 0
                      ? formatINR(c.activePrincipalPaise)
                      : "—"}
                  </Td>
                  <Td className="text-xs text-slate-600">
                    {c.activeLoansCount} active / {c.totalLoansCount} total
                  </Td>
                  <Td>
                    {c.hasOverdue ? (
                      <Badge variant="danger">Overdue</Badge>
                    ) : c.activeLoansCount > 0 ? (
                      <Badge variant="success">Active</Badge>
                    ) : c.status === "inactive" ? (
                      <Badge variant="neutral">Inactive</Badge>
                    ) : (
                      <Badge variant="info">No Active Loan</Badge>
                    )}
                  </Td>
                  <Td className="text-right">
                    <div className="inline-flex items-center gap-1.5">
                      <Link href={`/customers/${c.id}`}>
                        <Button variant="outline" size="sm">
                          <Eye className="h-3.5 w-3.5" />
                          Statement
                        </Button>
                      </Link>
                      {canManageCustomers && (
                        <Button
                          variant="ghost"
                          size="icon"
                          onClick={() => openEdit(c)}
                          title="Edit customer"
                        >
                          <Pencil className="h-4 w-4 text-slate-600" />
                        </Button>
                      )}
                    </div>
                  </Td>
                </tr>
              ))
            )}
          </tbody>
        </Table>
      </Card>

      <Modal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title={editing ? `Edit Customer (${editing.customerCode})` : "Add New Customer"}
        subtitle="Store verified borrower contact details. Avoid storing sensitive identity document images unless required."
      >
        <form onSubmit={handleSubmit(onSubmit)} className="space-y-4">
          {serverError && (
            <div className="rounded-lg border border-red-200 bg-red-50 p-3 text-xs text-red-700">
              {serverError}
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <Label htmlFor="cust-name">Full Name *</Label>
              <Input id="cust-name" placeholder="Ravi Kumar" {...register("name")} />
              {errors.name && (
                <p className="mt-1 text-xs text-red-600">{errors.name.message}</p>
              )}
            </div>
            <div>
              <Label htmlFor="cust-phone">Mobile Number *</Label>
              <Input id="cust-phone" placeholder="9876543210" {...register("phone")} />
              {errors.phone && (
                <p className="mt-1 text-xs text-red-600">{errors.phone.message}</p>
              )}
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <Label htmlFor="cust-alt">Alternate Mobile</Label>
              <Input id="cust-alt" placeholder="Optional" {...register("alternatePhone")} />
              {errors.alternatePhone && (
                <p className="mt-1 text-xs text-red-600">{errors.alternatePhone.message}</p>
              )}
            </div>
            <div>
              <Label htmlFor="cust-status">Profile Status</Label>
              <Select id="cust-status" {...register("status")}>
                <option value="active">Active</option>
                <option value="inactive">Inactive</option>
              </Select>
            </div>
          </div>

          <div>
            <Label htmlFor="cust-address">Address *</Label>
            <Textarea
              id="cust-address"
              placeholder="Street, area, city, pincode"
              {...register("address")}
            />
            {errors.address && (
              <p className="mt-1 text-xs text-red-600">{errors.address.message}</p>
            )}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <Label htmlFor="cust-occ">Occupation / Business</Label>
              <Input id="cust-occ" placeholder="Optional" {...register("occupation")} />
            </div>
            <div>
              <Label htmlFor="cust-ref">Reference / Introducer</Label>
              <Input id="cust-ref" placeholder="Optional" {...register("referenceName")} />
            </div>
          </div>

          <div>
            <Label htmlFor="cust-notes">Supporting Notes</Label>
            <Textarea id="cust-notes" placeholder="Optional remarks..." {...register("notes")} />
          </div>

          <div className="flex justify-end gap-2.5 pt-2">
            <Button type="button" variant="outline" onClick={() => setModalOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" disabled={isSubmitting}>
              {isSubmitting ? "Saving..." : editing ? "Save Changes" : "Create Customer"}
            </Button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
