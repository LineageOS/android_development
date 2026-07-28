typedef struct {
  volatile enum { NESTED = 20 } field1;
} Struct;

enum { GLOBAL = 21 } global_variable, global_array[2], *global_ptr;

#ifdef __cplusplus
extern "C" {
#endif
void c_function(Struct *s);
#ifdef __cplusplus
}
#endif
