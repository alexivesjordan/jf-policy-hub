import { AutoApplyForm, CategoryForm } from "@/components/admin-forms";
import { Card } from "@/components/pulse/ui";
import { PageHeader } from "@/components/pulse/page-header";
import { listCategories } from "@/features/policies/queries";
import { requirePeopleEditor } from "@/lib/auth";

export const metadata = { title: "Categories" };

export default async function CategoriesPage() {
  await requirePeopleEditor();
  const categories = await listCategories();

  return (
    <div className="mx-auto max-w-3xl space-y-6">
      <PageHeader eyebrow="Pulse Policy" title="Categories" />
      <Card>
        <CategoryForm />
      </Card>
      <div className="space-y-3">
        {categories.map((category) => (
          <AutoApplyForm key={category.id} category={category} />
        ))}
      </div>
    </div>
  );
}
