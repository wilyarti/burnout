SUBDIRS := 01_types_bits 02_sections_storage 03_control_flow 04_pointers_strings \
           05_functions_abi 06_structs_layout 07_build_volatile 08_heap_asan

.PHONY: test-solution clean

test-solution:
	@for d in $(SUBDIRS); do \
		echo "=== $$d ==="; \
		$(MAKE) -C $$d test-solution || exit 1; \
	done
	@echo "ALL 8 TRACK 2.5 LAB SOLUTIONS PASSED!"

clean:
	@for d in $(SUBDIRS); do $(MAKE) -C $$d clean; done
