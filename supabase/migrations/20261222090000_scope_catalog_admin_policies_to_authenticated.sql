-- Forward migration
-- Change only the target role of six admin policies.

ALTER POLICY collections_admin_manage
ON public.collections
TO authenticated;

ALTER POLICY curated_lists_admin_manage
ON public.curated_lists
TO authenticated;

ALTER POLICY tags_admin_manage
ON public.tags
TO authenticated;

ALTER POLICY curated_list_products_admin_manage
ON public.curated_list_products
TO authenticated;

ALTER POLICY product_collections_admin_manage
ON public.product_collections
TO authenticated;

ALTER POLICY product_tags_admin_manage
ON public.product_tags
TO authenticated;
