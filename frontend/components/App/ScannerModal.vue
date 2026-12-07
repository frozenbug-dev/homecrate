<template>
  <Dialog :dialog-id="DialogID.Scanner">
    <!-- Full screen: the AR view draws its own back button, so no close button here -->
    <DialogContent
      disable-close
      :aria-describedby="undefined"
      class="top-0 left-0 block h-dvh w-dvw max-w-none translate-x-0 translate-y-0 overflow-hidden rounded-none border-0 bg-black p-0 sm:rounded-none"
    >
      <DialogTitle class="sr-only">{{ t("scanner.title") }}</DialogTitle>
      <ScannerARView @close="closeDialog(DialogID.Scanner)" @lookup-product="lookupProduct" />
    </DialogContent>
  </Dialog>
</template>

<script setup lang="ts">
  import { useI18n } from "vue-i18n";
  import { DialogID } from "@/components/ui/dialog-provider/utils";
  import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog";
  import { useDialog } from "@/components/ui/dialog-provider";
  import ScannerARView from "@/components/Scanner/ARView.vue";

  const { t } = useI18n();
  const { activeDialog, openDialog, closeDialog } = useDialog();
  const route = useRoute();

  // Opening the product import replaces this dialog, which stops the camera.
  function lookupProduct(barcode: string) {
    openDialog(DialogID.ProductImport, { params: { barcode } });
  }

  // Tapping a scanned item or place navigates to it; close the scanner over the new page.
  watch(
    () => route.fullPath,
    () => {
      if (activeDialog.value === DialogID.Scanner) closeDialog(DialogID.Scanner);
    }
  );
</script>
