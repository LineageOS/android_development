namespace Ns {

template <typename T> struct Template {
  struct {
    T nested1;
  } field4;
};

void cpp_function(Ns::Template<int> *t);

} // namespace Ns

Ns::Template<int> template_var;
